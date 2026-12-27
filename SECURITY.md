# Security Policy

## Reporting a vulnerability
Email **eric@medev.ai** (or use GitHub's "Report a vulnerability" private advisory button).
Please include steps to reproduce. I aim to acknowledge within 72 hours.

## Scope
- https://rocksystems.cloud and https://d.rocksystems.cloud
- This repository

Out of scope: denial of service, volumetric scanning, social engineering, physical attacks,
and anything touching other people's accounts or data.

## Safe harbor
Good-faith research that follows this policy will not be pursued. Hall of fame at `/sec`.

## Design notes
- Static SPA on AWS Amplify; data and auth in Supabase with Row Level Security on every table.
- Security headers live in `customHttp.yml`. A strict CSP runs in report-only mode until
  inline scripts/eval are fully removed.
- Database hardening lives in `supabase/migrations/`.
- Some decoy routes exist on purpose. Their hits are logged without storing credentials
  or raw IP addresses (daily-salted hash only).
