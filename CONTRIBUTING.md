# Contributing to DevTrack

Thank you for your interest in contributing to **DevTrack**! We welcome contributions from everyone in the community.

## Getting Started

1. **Fork the repository** at [https://github.com/Vortex-16/DevTrack](https://github.com/Vortex-16/DevTrack).
2. **Clone your fork** locally:
    ```bash
    git clone https://github.com/Vortex-16/DevTrack.git
    cd DevTrack
    ```
3. **Install dependencies** across root, server, and client:
    ```bash
    npm install
    cd server && npm install
    cd ../client && npm install
    ```
4. **Create a new branch** for your changes:
    ```bash
    git checkout -b feat/your-feature-name
    ```

## Development & Quality Standards

Before opening a Pull Request, please ensure all local checks pass:

- **Linting (Client)**:
    ```bash
    cd client && npm run lint
    ```
- **Unit Tests (Server)**:
    ```bash
    cd server && npm test
    ```
- **Production Build Check (Client)**:
    ```bash
    cd client && npm run build
    ```
- **Code Formatting**: Prettier and Husky pre-commit hooks automatically format staged files. You can also run `npm run format` from the project root.
- **Commit Messages**: This repository enforces [Conventional Commits](https://www.conventionalcommits.org/) via Commitlint (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`, `ci:`, `perf:`, `style:`, `build:`). Keep subjects concise (5–72 characters).
- **Security**: Never commit `.env` files, API keys, or secrets. All PRs are automatically scanned by **Gitleaks**, **CodeQL**, and **Dependency Review**.

## How to Contribute

### Reporting Bugs

- Use the [Bug Report template](.github/ISSUE_TEMPLATE/bug_report.md) when opening an issue.
- Describe the bug clearly and provide steps to reproduce.

### Suggesting Features

- Use the [Feature Request template](.github/ISSUE_TEMPLATE/feature_request.md) when opening an issue.
- Explain why this feature would be useful and how it should work.

### Pull Requests

1. Fill out the [Pull Request template](.github/PULL_REQUEST_TEMPLATE.md).
2. Ensure CI checks (`Code Quality & Lint`, `Build & Test`, `Gitleaks Secret Scan`, `CodeQL`) pass.
3. Open a Pull Request against the `main` branch and wait for maintainer review.

## Code of Conduct

Please note that this project is released with a [Contributor Covenant Code of Conduct](CODE_OF_CONDUCT.md). By participating in this project, you agree to abide by its terms.

## Contact

For questions or maintainer inquiries, open an issue on [GitHub](https://github.com/Vortex-16/DevTrack/issues) or reach out to the Alpha Coders team at [alpha4coders@gmail.com](mailto:alpha4coders@gmail.com).
