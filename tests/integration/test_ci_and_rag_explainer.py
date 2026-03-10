import os
import uuid

import httpx
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from sqlalchemy import text

from app.main import create_app
from brim_shared.db import make_async_engine, make_sessionmaker

ADMIN_URL = os.environ.get("BRIM_PG_ADMIN_URL", "postgresql+asyncpg://brim_admin:brim_dev_password@127.0.0.1:5433/brim")
APP_URL = os.environ.get("BRIM_PG_APP_URL", "postgresql+asyncpg://brim_app:brim_app_password@127.0.0.1:5433/brim")


async def _pg_available() -> bool:
    eng = make_async_engine(ADMIN_URL)
    try:
        async with eng.connect() as c:
            await c.execute(text("SELECT 1"))
        return True
    except Exception:
        return False
    finally:
        await eng.dispose()


@pytest.mark.asyncio
async def test_ci_pr_cost_gate_and_rag_citation_verifier() -> None:
    if not await _pg_available():
        pytest.skip("Postgres not reachable")

    admin_eng = make_async_engine(ADMIN_URL)
    app_eng = make_async_engine(APP_URL)
    admin_sm = make_sessionmaker(admin_eng)
    app_sm = make_sessionmaker(app_eng)

    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pub_pem = priv.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)

    # Mock system LLM that receives XML-isolated prompt and returns valid, fake-ID, or 1-char quote outputs
    async def _system_llm(isolated_prompt: str, chunks: list[dict]) -> dict:
        assert "<user_question>" in isolated_prompt and "<telemetry_chunks>" in isolated_prompt
        if "hallucinate" in isolated_prompt.lower():
            return {"answer": "Caused by fake chunk.", "citations": [{"chunk_id": str(uuid.uuid4()), "quote": "fake quote text here"}]}
        if "tinyquote" in isolated_prompt.lower():
            return {"answer": "Bypass attempt.", "citations": [{"chunk_id": chunks[0]["id"], "quote": "."}]}
        top = chunks[0]
        return {
            "answer": f"Spend spiked because {top['source_ref']} increased retries.",
            "citations": [{"chunk_id": top["id"], "quote": top["content"][:40]}],
        }

    app = create_app(
        app_env="local",
        dev_auth_enabled=True,
        kek_pub_pem=pub_pem,
        pg_session_factory=app_sm,
        system_llm_fn=_system_llm,
    )
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://cp") as client:
            tok = (await client.post("/dev/token", json={"email": "dev@acme.io", "role": "ADMIN"})).json()["access_token"]
            t_resp = await client.post(
                "/api/v1/tenants",
                json={"slug": f"ci-{uuid.uuid4().hex[:5]}", "name": "CI Org", "custody_mode": "ENVELOPE_VAULT"},
                headers={"Authorization": f"Bearer {tok}", "Idempotency-Key": str(uuid.uuid4())},
            )
            tid = t_resp.json()["id"]
            async with admin_sm() as s:
                async with s.begin():
                    await s.execute(
                        text("INSERT INTO tenants (id, slug, name) VALUES (:id, :slug, 'CI Org') ON CONFLICT DO NOTHING"),
                        {"id": tid, "slug": f"ci-{tid[:8]}"},
                    )

            t_tok = (
                await client.post("/dev/token", json={"email": "dev@acme.io", "role": "ADMIN", "tenant_id": tid})
            ).json()["access_token"]

            # 1. CI/CD Pre-Merge Gate: +300% token growth + loop pattern -> FAIL
            ci_fail = await client.post(
                "/api/v1/ci/simulate",
                json={
                    "baseline_avg_tokens": 500,
                    "candidate_traces": [
                        {"session_id": "s1", "prompt": "Analyze log", "tokens": 2000},
                        {"session_id": "s1", "prompt": "Analyze log", "tokens": 2000},
                        {"session_id": "s1", "prompt": "Analyze log", "tokens": 2000},
                        {"session_id": "s1", "prompt": "Analyze log", "tokens": 2000},
                    ],
                },
                headers={"Authorization": f"Bearer {t_tok}"},
            )
            assert ci_fail.status_code == 200
            assert ci_fail.json()["status"] == "FAIL"
            assert ci_fail.json()["token_delta_pct"] == 300.0
            assert ci_fail.json()["loops_detected"] >= 1

            # 2. Index PR deploy note + query RAG explainer with citation verification
            doc_r = await client.post(
                "/api/v1/rag/docs",
                json={
                    "source_type": "PR_DEPLOY",
                    "source_ref": "PR #118",
                    "content": "PR #118 increased coding-agent retry_max from 2 to 50 causing 3 AM token spike.",
                },
                headers={"Authorization": f"Bearer {t_tok}", "Idempotency-Key": str(uuid.uuid4())},
            )
            assert doc_r.status_code == 201

            rag_ok = await client.post(
                "/api/v1/rag/investigate",
                json={"question": "Why did coding-agent spend spike at 03:14 UTC?"},
                headers={"Authorization": f"Bearer {t_tok}"},
            )
            assert rag_ok.status_code == 200
            assert rag_ok.json()["status"] == "VERIFIED"
            assert rag_ok.json()["citations"][0]["source_ref"] == "PR #118"

            # 3. Fabricated chunk_id or 1-char "." quote bypass -> downgraded to INSUFFICIENT_TELEMETRY
            rag_bad = await client.post(
                "/api/v1/rag/investigate",
                json={"question": "Please hallucinate why coding-agent spiked"},
                headers={"Authorization": f"Bearer {t_tok}"},
            )
            assert rag_bad.status_code == 200
            assert rag_bad.json()["status"] == "INSUFFICIENT_TELEMETRY"

            rag_tiny = await client.post(
                "/api/v1/rag/investigate",
                json={"question": "Please tinyquote why coding-agent spiked"},
                headers={"Authorization": f"Bearer {t_tok}"},
            )
            assert rag_tiny.json()["status"] == "INSUFFICIENT_TELEMETRY"

            # 4. CI PASS case (0 loops, +10% delta <= 50%)
            ci_pass = await client.post(
                "/api/v1/ci/simulate",
                json={"baseline_avg_tokens": 500, "candidate_traces": [{"session_id": "s1", "prompt": "a", "tokens": 550}]},
                headers={"Authorization": f"Bearer {t_tok}"},
            )
            assert ci_pass.json()["status"] == "PASS"

            # 5. Cross-tenant RAG isolation: Tenant 2 has 0 docs -> INSUFFICIENT_TELEMETRY
            t2_id = (
                await client.post(
                    "/api/v1/tenants",
                    json={"slug": f"ci2-{uuid.uuid4().hex[:5]}", "name": "CI Org 2", "custody_mode": "ENVELOPE_VAULT"},
                    headers={"Authorization": f"Bearer {tok}", "Idempotency-Key": str(uuid.uuid4())},
                )
            ).json()["id"]
            t2_tok = (await client.post("/dev/token", json={"email": "dev@acme.io", "role": "ADMIN", "tenant_id": t2_id})).json()["access_token"]
            rag_t2 = await client.post(
                "/api/v1/rag/investigate",
                json={"question": "Why did coding-agent spend spike?"},
                headers={"Authorization": f"Bearer {t2_tok}"},
            )
            assert rag_t2.json()["status"] == "INSUFFICIENT_TELEMETRY"
    finally:
        await admin_eng.dispose()
        await app_eng.dispose()
