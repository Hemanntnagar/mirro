import config from "../../vercel.json" with { type: "json" };
export default {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: config.headers[0].headers }];
  },
  async rewrites() {
    const api = process.env.API_ORIGIN || "http://127.0.0.1:38760";
    return [
      {
        source: "/api/live",
        destination:
          (process.env.LIVE_ORIGIN || "http://127.0.0.1:38759") + "/api/live",
      },
      ...["app.js", "styles.css", "api/:path*"]
        .map((path) => ({ source: "/" + path, destination: api + "/" + path }))
        .concat([
          { source: "/board/:id", destination: "/" },
          { source: "/boards/:id", destination: "/" },
        ]),
    ];
  },
};
