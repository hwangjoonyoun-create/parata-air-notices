# Lounge airport weather

The TV page is published at https://hwangjoonyoun-create.github.io/parata-air-notices/weather/.

The scheduled GitHub Actions workflow runs at :07 and :37 UTC each hour. It fetches the 14 stations in a single METAR and a single TAF request, using the shared server-side function in `weather.mjs`. Only `latest.json` on the dedicated `weather-data` branch is committed. Website and video builds are independent of weather updates. The display polls for JSON every 30 minutes; updates can be delayed by the upstream API or the GitHub schedule.

For on-demand server access, deploy `weather.mjs` as a Cloudflare Worker (module syntax, no secrets required). Its GET /weather endpoint returns the same JSON shape, caches successful results for 15 minutes, and enables CORS. After deployment, check that the endpoint returns valid METAR and TAF maps with a UTC fetched timestamp, then set WX_URL in weather/index.html to the Worker endpoint. Commit the page to trigger the Pages deployment.

On first load, the page shows missing-data placeholders until weather is received. If an update fails, it retains the last successful response and labels the failure; responses older than one hour are marked delayed. The 2026-12-13 snapshot is only for an explicitly unconfigured prototype.
