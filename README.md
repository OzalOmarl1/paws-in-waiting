# Paws in Waiting

A small web app for the PetFinder.my AI Fur Good hackathon. It estimates, on the day a rescue pet is listed, how likely the
pet is to still be waiting for a home after 100 days, and lets donors sponsor the care of the pets most likely to wait.

Live demo: https://ozalomarl1.github.io/paws-in-waiting/ (parity test: `/test.html`)

Everything runs in the browser. There is no server, no database and no paid API, so it can be hosted for free on any
static host.

## Files

| File | What it is |
|---|---|
| `index.html`, `style.css`, `app.js` | The site: sponsor queue, rescuer form, sandbox checkout, abuse checks |
| `long_stay_model.json` | The trained model (LightGBM trees, text model weights, calibration table). Produced by the Kaggle notebook |
| `long_stay_scorer.js` | Scores one listing from `long_stay_model.json`. Produced by the Kaggle notebook |
| `labels.json` | Breed, colour and state lists for the form. Produced by the Kaggle notebook |
| `parity_sample.json` | 300 synthetic listings with the scores Python gave them. Produced by the Kaggle notebook |
| `test.html` | Re-scores the parity sample in your browser and checks it matches Python |

The four generated files come from the notebook's Output tab:
https://www.kaggle.com/code/ozalomarli/paws-in-waiting-long-stay-risk-model-and-validati

## Run locally

```
python -m http.server 8000
```

then open http://localhost:8000. Opening `index.html` straight from disk does not work, because browsers block `fetch`
on `file://` pages.

## Deploy on GitHub Pages

1. Put all files in the root of a public repository.
2. Settings > Pages > Build and deployment: Source "Deploy from a branch", branch `main`, folder `/ (root)`.
3. The site appears at `https://<user>.github.io/<repo>/` after a minute or two.
4. Open `/test.html` on the live site; it should say PASS.

## What is simulated

- Payments: the checkout never collects card details and no money moves. A real version would hand off to a payment
  provider's hosted checkout (in Malaysia, for example, an FPX / e-wallet provider) and pay out to the rescuer's account.
- The pets in the queue are made up. No PetFinder.my listing data is shown on the site, and the site never contacts
  PetFinder.my.
- The donation ledger and matched-gift balance live in your browser's local storage.

## Model and validation

See the notebook for the full method. In short: grouped by rescuer, ROC-AUC 0.762 (95% interval 0.747-0.778); of the 10%
of listings it ranks riskiest, 66% really waited 100+ days; calibrated within 2 points per decile; the browser scorer
matches LightGBM to within 1e-6.

## Licence

MIT, see `LICENSE`.
