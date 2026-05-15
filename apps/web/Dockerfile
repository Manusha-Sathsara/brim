FROM node:22-alpine AS builder
WORKDIR /app
ARG NEXT_PUBLIC_PROXY_BASE_URL=http://localhost:8000/v1
ENV NEXT_PUBLIC_PROXY_BASE_URL=$NEXT_PUBLIC_PROXY_BASE_URL

COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci --maxsockets=3 --fetch-retries=8 --fetch-retry-mintimeout=10000 --fetch-retry-maxtimeout=120000

COPY apps/web ./
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0

COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

EXPOSE 3000
CMD ["node", "server.js"]
