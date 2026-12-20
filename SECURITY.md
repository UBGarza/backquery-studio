# Security

## Reporting a problem

Please report security problems privately, not in a public issue or pull request.

Use GitHub's private reporting: open the repository's **Security** tab and choose **Report a vulnerability**. Only the maintainer can see the report.

Include what you found, the steps to reproduce it, and the version or commit you tested. You'll get a reply as soon as possible; this is a small project maintained in spare time, so please allow a few days.

## What's in scope

Backquery Studio is built to run on your own computer. By default the API, the web app, and PostgreSQL accept connections from this machine only. Reports are especially welcome about:

- API keys leaking: into the browser, a response, the log, the database, or a Docker image
- ways to reach the API or the database from another machine while the default settings are in place
- anything that lets one request read or change data it shouldn't

Problems that need someone to have already changed the defaults (for example, setting `HOST=0.0.0.0` on a shared network) are still worth hearing about, but are lower priority.

## Supported versions

Only the latest commit on `main` gets fixes.
