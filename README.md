# DevLens AI Reviewer 🤖🔍

DevLens AI is an automated, AI-powered code reviewer built as a GitHub App. It analyzes Pull Requests in real-time using Nvidia NIM (Llama 3.1 70B / DeepSeek) and provides structured, actionable feedback directly on GitHub.

![DevLens AI Review](screenshot.png)

## Features

- **Automated PR Reviews**: Automatically triggers when a PR is opened or synchronized.
- **Deep Code Analysis**: Catches security vulnerabilities (like hardcoded secrets), performance bottlenecks, and architectural weaknesses.
- **Structured Feedback**: Provides a comprehensive report including a **Verdict** (✅ APPROVED, ⚠️ REQUEST_CHANGES, ❌ CRITICAL) and a **Quality Score** (0-100).
- **De-duplication Logic**: Prevents spamming comments by remembering previously reviewed commits.
- **Local CLI Mode**: Includes a local audit tool (`npm run review .`) to run project-wide scans without pushing to GitHub.
- **Persistent Memory**: Uses Prisma & SQLite to track reviewed PRs and store historical quality scores.

## Technologies Used

- **Node.js & Express**: Webhook server.
- **Octokit**: GitHub App authentication and API integration.
- **Nvidia NIM**: High-performance AI model inference (Llama 3.1 70B / DeepSeek-V4-Pro).
- **Prisma & SQLite**: Database for state management and de-duplication.
- **Smee.io**: Local webhook payload delivery.

## Local Setup

1. Clone the repository and install dependencies:
   \`\`\`bash
   npm install
   \`\`\`

2. Set up your `.env` file based on `.env.example`:
   \`\`\`
   PORT=3005
   DATABASE_URL="file:./dev.db"
   NVIDIA_API_KEY="your_nvidia_nim_key"
   GITHUB_APP_ID="your_github_app_id"
   GITHUB_PRIVATE_KEY="your_private_key"
   GITHUB_WEBHOOK_SECRET="your_webhook_secret"
   \`\`\`

3. Initialize the database:
   \`\`\`bash
   npx prisma db push
   \`\`\`

4. Run the development server:
   \`\`\`bash
   npm run dev
   \`\`\`

5. In a separate terminal, forward the webhooks using smee:
   \`\`\`bash
   npx smee -u <YOUR_SMEE_URL> -t http://localhost:3005/api/webhook
   \`\`\`

## Using the CLI

To audit a local project without GitHub:
\`\`\`bash
npm run review <path-to-folder>
\`\`\`
This will generate a `devlens-report.md` with a full architectural audit and total score.
