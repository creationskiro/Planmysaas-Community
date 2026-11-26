# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Report it privately through GitHub: on this repository, open the **Security** tab and choose **Report a vulnerability**. Include what you found, how to reproduce it, and the version (`git rev-parse --short HEAD`).

We aim to reply within 3 working days and to ship a fix for confirmed high-severity issues within 14 days. We will credit you in the release notes unless you ask us not to.

## Supported versions

Only the latest commit on `main` receives security fixes. Upgrade before reporting if you can.

## Running it safely

- Use long random values for `JWT_SECRET` and `AI_KEYS_ENC_KEY`, and never reuse them between installs.
- Put the app behind HTTPS, and set `APP_URL` to the HTTPS address.
- Set `ALLOW_SIGNUPS=false` once your team has accounts, so strangers cannot sign up and spend your AI key.
- Do not expose the Postgres port outside the Docker network.
- Back up the `db` and `uploads` volumes.
