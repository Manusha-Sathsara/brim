import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  scenarios: {
    kill_window: {
      executor: "constant-vus",
      vus: 4,
      duration: "7s",
    },
    post_eviction: {
      executor: "constant-vus",
      vus: 4,
      startTime: "7s",
      duration: "5s",
    },
  },
  thresholds: {
    "http_req_failed{scenario:kill_window}": ["rate<0.02"],
    "http_req_failed{scenario:post_eviction}": ["rate==0"],
    http_req_duration: ["p(95)<500"],
  },
};

const TARGET = __ENV.BRIM_GATEWAY_URL || "http://host.docker.internal:8000/v1/chat/completions";

export default function () {
  const uniquePrompt = `Failover check vu=${__VU} iter=${__ITER} rand=${Math.random()}`;
  const payload = JSON.stringify({
    model: "mock-gpt-4o",
    messages: [{ role: "user", content: uniquePrompt }],
  });

  const res = http.post(TARGET, payload, {
    headers: {
      Authorization: "Bearer brm_vk_demo",
      "Content-Type": "application/json",
    },
  });

  check(res, {
    "status is 200": (r) => r.status === 200,
  });
  sleep(0.15);
}
