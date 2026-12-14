# Rakshak

Rakshak is a healthcare and emergency-support project in progress. The long-term vision is to connect patients with clinicians, medicine providers, blood donors, hospitals, and emergency services, while keeping health information under patient control. Offline communication during outages is a separate research goal.

## Website prototype

The repository root contains a static public-facing overview of the care-network vision and a mock refill-request flow. The demo uses fictional selections, keeps them in page memory only, and never contacts a care provider or sends or saves the selections. The service search also runs in the browser without transmitting the query. No dependencies or build step are needed; open `index.html` directly or run:

```sh
python3 -m http.server 8000
```

Then visit <http://localhost:8000>.

The `Deploy website to GitHub Pages` workflow publishes only the website files (`index.html`, `styles.css`, `app.js`, and `favicon.svg`) when changes are pushed to `main`. GitHub Pages must be enabled for this repository with **GitHub Actions** selected as the build and deployment source in repository Settings → Pages.

## Existing emergency-detection demo

The earlier accident-detection experiment remains under `frontend/`, with its Node.js backend under `backend/`. It is a prototype, not a validated emergency-response service. Its current interface and backend have not been integrated with the website prototype.

## Important safety and privacy limits

Neither the website prototype nor the emergency-detection demo should be relied on for medical advice, medicine orders or delivery, emergency dispatch, or real-world patient records. In an emergency, contact local emergency services directly. The website itself does not connect doctors, pharmacies, hospitals, donors, or emergency providers and does not store patient information.

Before any real-world pilot, Rakshak needs verified provider partnerships, appropriate local regulatory review, patient-consent and access controls, security and safety testing, and clear operational responsibility. Offline or radio messaging also requires feasibility testing and review of applicable communications rules.
