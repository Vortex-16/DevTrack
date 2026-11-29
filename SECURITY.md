# Security Policy

## Supported Versions

The following versions of DevTrack are currently being supported with security updates.

| Version | Supported          |
| ------- | ------------------ |
| 1.0.x   | :white_check_mark: |
| < 1.0   | :x:                |

## Security Controls & Automated Scanning

DevTrack enforces layered security checks across code, dependencies, and runtime:

- **Static Application Security Testing (SAST)**: Automated GitHub CodeQL (`security-and-quality`) analysis on every push and pull request.
- **Secret Scanning**: Gitleaks scans full commit history and pull requests to prevent accidental credential or API key exposure.
- **Dependency Management**: Dependabot weekly security updates and `npm audit` checks on production dependencies, plus PR Dependency Review.
- **Runtime & Data Protection**:
    - GitHub elevated OAuth tokens are encrypted at rest using **AES-256-GCM**.
    - Express API endpoints are hardened with **Helmet**, strict **CORS**, **Joi** input validation, and **express-rate-limit**.
    - Payment webhooks verify cryptographic signatures (`stripe-signature`).

## Reporting a Vulnerability

We take the security of DevTrack seriously. If you believe you have found a security vulnerability, please report it responsibly by following these steps:

1. **Do not open a public GitHub issue or pull request.**
2. Report privately via [GitHub Security Advisories](https://github.com/Vortex-16/DevTrack/security/advisories/new) or send an email to [alpha4coders@gmail.com](mailto:alpha4coders@gmail.com).
3. Include a detailed description of the vulnerability, steps to reproduce, affected files/endpoints, and potential impact.

We will acknowledge your report within **48 hours** and provide a timeline for remediation and coordinated disclosure.
