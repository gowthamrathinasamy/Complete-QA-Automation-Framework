# Performance testing

`performance/` holds [k6](https://grafana.com/docs/k6/latest/) tests for the bundled practice API. Shoppers browse products, and customers place and cancel orders.

| Profile | Traffic | Limits |
| --- | --- | --- |
| `smoke` | One user per journey, 10 seconds | Under 1% failed requests, 95% of responses within 200 ms, 99% within 500 ms |
| `load` | About 170 requests per second for 1 minute | The same |
| `stress` | Rising to about 1,900 requests per second over 2 minutes | Under 5% failed requests, 95% of responses within 1 second |

They have their own GitHub Actions workflow, **Performance**, which runs on demand, weekly, and when the performance files change. Each run first slows the API down on purpose and confirms that the limits notice. With k6 installed they also run locally:

```bash
npm run test:perf -- load
```

The command starts the API itself, and the script refuses any address that is not on this computer. Because the API and k6 share one machine, the results show changes between runs; they do not predict how a deployed system would perform. Results are written to `performance-results/`.

k6 accepts only ES modules, so this folder is the one exception to CommonJS.

In GitHub Actions the main figures of each run are shown as a notice on the run page, and the full report is in the `performance-report` artifact.
