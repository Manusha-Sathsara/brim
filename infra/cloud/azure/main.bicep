@description('Azure region pinned to US East for proximity to Neon/Upstash free tiers.')
param location string = 'eastus'

@description('Resource naming prefix.')
param prefix string = 'brim'

@description('Container image tag for Brim Python services.')
param imageRepo string = 'ghcr.io/manusha-sathsara/brim'
param imageTag string = 'latest'

@description('Set to 0 for $0 idle (cold start); set to 1 during live demos for <800ms Fail-Open SLA.')
param proxyMinReplicas int = 0

@secure()
param databaseUrl string

@secure()
param redisUrl string

@secure()
param mongoUrl string

@secure()
param internalSecret string

@secure()
param kekPublicPem string

@secure()
param kekPrivatePem string

@secure()
param jwtPublicPem string = ''

param jwtIssuer string = 'https://auth.brim.dev'

@description('Email address for Azure Student Credit budget alerts ($10 / $25 / $50).')
param alertEmail string = 'finops@example.com'

@description('Budget start date in yyyy-MM-dd format.')
param budgetStartDate string = '2026-04-01'

resource logAnalytics 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: '${prefix}-logs'
  location: location
  properties: {
    sku: {
      name: 'PerGB2018'
    }
    retentionInDays: 30
  }
}

resource acaEnv 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: '${prefix}-env'
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logAnalytics.properties.customerId
        sharedKey: logAnalytics.listKeys().primarySharedKey
      }
    }
  }
}

resource workerGrpcApp 'Microsoft.App/containerApps@2024-03-01' = {
  name: '${prefix}-worker'
  location: location
  properties: {
    managedEnvironmentId: acaEnv.id
    configuration: {
      ingress: {
        external: false
        targetPort: 9090
        transport: 'http2'
      }
      secrets: [
        { name: 'db-url', value: databaseUrl }
        { name: 'redis-url', value: redisUrl }
        { name: 'mongo-url', value: mongoUrl }
        { name: 'internal-secret', value: internalSecret }
      ]
    }
    template: {
      containers: [
        {
          name: 'worker-cron'
          image: '${imageRepo}:${imageTag}'
          command: ['python', '-m', 'brim_worker.entrypoint']
          resources: {
            cpu: json('0.25')
            memory: '0.5Gi'
          }
          env: [
            { name: 'BRIM_DATABASE_URL', secretRef: 'db-url' }
            { name: 'BRIM_REDIS_URL', secretRef: 'redis-url' }
            { name: 'BRIM_MONGO_URL', secretRef: 'mongo-url' }
            { name: 'BRIM_INTERNAL_SECRET', secretRef: 'internal-secret' }
            { name: 'BRIM_GRPC_BIND', value: '0.0.0.0:9090' }
          ]
        }
      ]
      scale: {
        minReplicas: 0
        maxReplicas: 2
      }
    }
  }
}

resource controlPlaneApp 'Microsoft.App/containerApps@2024-03-01' = {
  name: '${prefix}-control-plane'
  location: location
  properties: {
    managedEnvironmentId: acaEnv.id
    configuration: {
      ingress: {
        external: true
        targetPort: 8001
        transport: 'auto'
      }
      secrets: [
        { name: 'db-url', value: databaseUrl }
        { name: 'redis-url', value: redisUrl }
        { name: 'mongo-url', value: mongoUrl }
        // Zero-Trust: control-plane holds ONLY KEK public key, NEVER kekPrivatePem.
        { name: 'kek-pub', value: kekPublicPem }
        { name: 'jwt-pub', value: jwtPublicPem }
      ]
    }
    template: {
      containers: [
        {
          name: 'control-plane'
          image: '${imageRepo}:${imageTag}'
          command: ['uvicorn', 'app.main:app', '--host', '0.0.0.0', '--port', '8001']
          resources: {
            cpu: json('0.25')
            memory: '0.5Gi'
          }
          env: [
            { name: 'APP_ENV', value: 'production' }
            { name: 'BRIM_DATABASE_URL', secretRef: 'db-url' }
            { name: 'BRIM_REDIS_URL', secretRef: 'redis-url' }
            { name: 'BRIM_MONGO_URL', secretRef: 'mongo-url' }
            { name: 'BRIM_KEK_PUBLIC_PEM', secretRef: 'kek-pub' }
            { name: 'BRIM_JWT_PUBLIC_PEM', secretRef: 'jwt-pub' }
            { name: 'BRIM_JWT_ISSUER', value: jwtIssuer }
          ]
        }
      ]
      scale: {
        minReplicas: 0
        maxReplicas: 2
      }
    }
  }
}

resource proxyGatewayApp 'Microsoft.App/containerApps@2024-03-01' = {
  name: '${prefix}-proxy'
  location: location
  properties: {
    managedEnvironmentId: acaEnv.id
    configuration: {
      ingress: {
        external: true
        targetPort: 8000
        transport: 'auto'
      }
      secrets: [
        { name: 'db-url', value: databaseUrl }
        { name: 'redis-url', value: redisUrl }
        { name: 'internal-secret', value: internalSecret }
        { name: 'kek-priv', value: kekPrivatePem }
      ]
    }
    template: {
      containers: [
        {
          name: 'proxy-gateway'
          image: '${imageRepo}:${imageTag}'
          command: ['uvicorn', 'brim_proxy.entrypoint:app', '--host', '0.0.0.0', '--port', '8000']
          resources: {
            cpu: json('0.5')
            memory: '1.0Gi'
          }
          env: [
            { name: 'APP_ENV', value: 'production' }
            { name: 'BRIM_DATABASE_URL', secretRef: 'db-url' }
            { name: 'BRIM_REDIS_URL', secretRef: 'redis-url' }
            { name: 'BRIM_INTERNAL_SECRET', secretRef: 'internal-secret' }
            { name: 'BRIM_KEK_PRIVATE_PEM', secretRef: 'kek-priv' }
            { name: 'BRIM_GRPC_TARGET', value: '${workerGrpcApp.properties.configuration.ingress.fqdn}:443' }
            { name: 'BRIM_GRPC_TLS', value: 'true' }
          ]
        }
      ]
      scale: {
        minReplicas: proxyMinReplicas
        maxReplicas: 4
      }
    }
  }
}

resource cronJob 'Microsoft.App/jobs@2024-03-01' = {
  name: '${prefix}-cron-job'
  location: location
  properties: {
    environmentId: acaEnv.id
    configuration: {
      triggerType: 'Schedule'
      replicaTimeout: 120
      replicaRetryLimit: 1
      scheduleTriggerConfig: {
        cronExpression: '*/15 * * * *'
        parallelism: 1
        replicaCompletionCount: 1
      }
      secrets: [
        { name: 'db-url', value: databaseUrl }
        { name: 'mongo-url', value: mongoUrl }
      ]
    }
    template: {
      containers: [
        {
          name: 'cron-tick'
          image: '${imageRepo}:${imageTag}'
          command: [
            'python'
            '-c'
            'import asyncio, os; from pymongo import AsyncMongoClient; from brim_shared.db import make_async_engine, make_sessionmaker; from brim_worker.cron.jobs import run_all_cron_jobs_once; asyncio.run(run_all_cron_jobs_once(make_sessionmaker(make_async_engine(os.environ["BRIM_DATABASE_URL"])), AsyncMongoClient(os.environ["BRIM_MONGO_URL"])["brim_telemetry"], "aca-job"))'
          ]
          resources: {
            cpu: json('0.25')
            memory: '0.5Gi'
          }
          env: [
            { name: 'BRIM_DATABASE_URL', secretRef: 'db-url' }
            { name: 'BRIM_MONGO_URL', secretRef: 'mongo-url' }
          ]
        }
      ]
    }
  }
}

// Budget alerts protecting Azure for Students $100 credit at $10 (20%), $25 (50%), and $50 (100%)
resource studentBudget 'Microsoft.Consumption/budgets@2023-11-01' = {
  name: '${prefix}-student-credit-guard'
  properties: {
    category: 'Cost'
    amount: 50
    timeGrain: 'Monthly'
    timePeriod: {
      startDate: budgetStartDate
    }
    notifications: {
      alert10Usd: {
        enabled: true
        operator: 'GreaterThan'
        threshold: 20
        thresholdType: 'Actual'
        contactEmails: [alertEmail]
      }
      alert25Usd: {
        enabled: true
        operator: 'GreaterThan'
        threshold: 50
        thresholdType: 'Actual'
        contactEmails: [alertEmail]
      }
      alert50UsdForecast: {
        enabled: true
        operator: 'GreaterThan'
        threshold: 100
        thresholdType: 'Forecasted'
        contactEmails: [alertEmail]
      }
    }
  }
}

output proxyUrl string = 'https://${proxyGatewayApp.properties.configuration.ingress.fqdn}'
output controlPlaneUrl string = 'https://${controlPlaneApp.properties.configuration.ingress.fqdn}'
output workerGrpcInternalFqdn string = workerGrpcApp.properties.configuration.ingress.fqdn
