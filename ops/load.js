import http from "k6/http";
import { check, sleep } from "k6";
const api = (__ENV.BASE_URL || "http://proxy") + "/api/";
export const options = {
  vus: 6,
  duration: "10s",
  thresholds: {
    checks: ["rate==1"],
    http_req_failed: ["rate==0"],
    http_req_duration: ["p(95)<1000"],
  },
};
export function setup() {
  const auth = http
    .post(api + "auth/guest", "{}", {
      headers: { "Content-Type": "application/json" },
    })
    .json();
  const headers = {
    Authorization: "Bearer " + auth.token,
    "Content-Type": "application/json",
  };
  const board = http.post(api + "boards", "{}", { headers }).json();
  if (!board.id) throw Error("Could not create test board");
  return { headers, path: api + "boards/" + board.id };
}
export default function ({ headers, path }) {
  const result = http.get(path + "/sync?since=0", { headers });
  check(result, {
    "read board cursor": (r) =>
      r.status === 200 && typeof r.json("cursor") === "number",
  });
  sleep(0.25);
}
