import express from 'express';
import { Webhooks } from '@octokit/webhooks';
import { App } from 'octokit';
import { PrismaClient } from '@prisma/client';
import OpenAI from 'openai';
import dotenv from 'dotenv';

dotenv.config();

console.log('--- Environment Check ---');
console.log('NVIDIA_API_KEY present:', !!process.env.NVIDIA_API_KEY);
console.log('GITHUB_APP_ID:', process.env.GITHUB_APP_ID);
console.log('-------------------------');

// Keep the process alive explicitly
setInterval(() => {}, 1000 * 60 * 60);

const app = express();
const prisma = new PrismaClient();
const port = process.env.PORT || 3000;

// Initialize OpenAI client to point to Nvidia NIM
const openai = new OpenAI({
  apiKey: process.env.NVIDIA_API_KEY,
  baseURL: 'https://integrate.api.nvidia.com/v1',
});

// Initialize GitHub App
const githubApp = new App({
  appId: process.env.GITHUB_APP_ID || '',
  privateKey: process.env.GITHUB_PRIVATE_KEY || '',
  webhooks: {
    secret: process.env.GITHUB_WEBHOOK_SECRET || '',
  },
});

const webhooks = new Webhooks({
  secret: process.env.GITHUB_WEBHOOK_SECRET || '',
});

app.use(express.json());

app.post('/api/webhook', async (req, res) => {
  const signature = req.headers['x-hub-signature-256'] as string;
  const event = req.headers['x-github-event'] as string;
  const id = req.headers['x-github-delivery'] as string;

  try {
    await webhooks.verifyAndReceive({
      id,
      name: event as any,
      payload: JSON.stringify(req.body),
      signature,
    });
    res.status(200).send('Event received');
  } catch (error) {
    console.error('Webhook verification failed:', error);
    res.status(400).send('Webhook verification failed');
  }
});

webhooks.on('pull_request.opened', async ({ payload }) => {
  await handlePullRequest(payload);
});

webhooks.on('pull_request.synchronize', async ({ payload }) => {
  await handlePullRequest(payload);
});

async function handlePullRequest(payload: any) {
  const { repository, pull_request, installation } = payload;
  if (!installation) {
    console.error('No installation ID found in the payload.');
    return;
  }

  const octokit = await githubApp.getInstallationOctokit(installation.id);

  console.log(`Analyzing PR #${pull_request.number} in ${repository.full_name}...`);

  // Ensure Repository exists in DB
  const repo = await prisma.repository.upsert({
    where: { githubId: repository.id },
    update: { fullName: repository.full_name },
    create: { githubId: repository.id, fullName: repository.full_name },
  });

  // Ensure PR exists in DB
  const pr = await prisma.pullRequest.upsert({
    where: { githubId: pull_request.id },
    update: { headSha: pull_request.head.sha, status: 'pending' },
    create: {
      githubId: pull_request.id,
      number: pull_request.number,
      repositoryId: repo.id,
      headSha: pull_request.head.sha,
    },
  });

  // DE-DUPLICATION: Check if this specific commit has already been reviewed
  const existingReview = await prisma.review.findFirst({
    where: {
      pullRequestId: pr.id,
      commitId: pull_request.head.sha
    }
  });

  if (existingReview) {
    console.log(`Commit ${pull_request.head.sha} already reviewed for PR #${pull_request.number}. Skipping.`);
    return;
  }

  try {
    // Fetch Diff
    const diffResponse = await octokit.rest.pulls.get({
      owner: repository.owner.login,
      repo: repository.name,
      pull_number: pull_request.number,
      mediaType: { format: 'diff' },
    });
    
    const diff = diffResponse.data as unknown as string;
    console.log('Diff fetched successfully. Length:', diff.length);
    
    if (!diff || diff.length === 0) {
      console.log('No diff found.');
      return;
    }

    // Call OpenAI
    const prompt = `
You are DevLens AI, a professional code reviewer. Analyze the following diff and provide a structured review.

### Mandatory Format:
1. **Verdict**: [APPROVED | REQUEST_CHANGES | CRITICAL]
2. **Score**: [0-100]
3. **Overall Assessment**: A brief summary.
4. **Potential Bugs or Edge Cases**: List issues.
5. **Code Quality & Best Practices**: Suggestions for improvement.
6. **Performance & Security**: Specific concerns.
7. **Recommendations**: Actionable steps.
8. **Updated Code Example**: Corrected version of a key snippet if applicable.

Pull Request Diff:
\`\`\`diff
${diff}
\`\`\`
`;

    console.log('Calling Nvidia AI (Llama 3.1)...');
    const aiResponse = await openai.chat.completions.create({
      model: 'meta/llama-3.1-70b-instruct',
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 1500,
    });
    console.log('AI response received.');

    const reviewContent = aiResponse.choices?.[0]?.message?.content;
    if (!reviewContent) {
      console.log('No review content generated.');
      return;
    }

    // Extract Score (e.g., Score: 85 or Score: [85])
    const scoreMatch = reviewContent.match(/Score:?\s*\[?(\d+)\]?/i);
    let score = scoreMatch ? parseInt(scoreMatch[1], 10) : null;
    
    // Ensure score is within bounds
    if (score !== null) {
      score = Math.max(0, Math.min(100, score));
    }
    
    // Extract Verdict
    const verdictMatch = reviewContent.match(/Verdict:?\s*\[?(\w+)\]?/i);
    const verdict = verdictMatch ? verdictMatch[1].toUpperCase() : 'REVIEWED';

    // Enhance content with badges
    let verdictEmoji = 'ℹ️';
    if (verdict === 'APPROVED') verdictEmoji = '✅';
    if (verdict === 'REQUEST_CHANGES') verdictEmoji = '⚠️';
    if (verdict === 'CRITICAL') verdictEmoji = '❌';

    const finalComment = `## 🤖 DevLens AI Review V2.0
### Verdict: ${verdictEmoji} ${verdict} | Score: ${score ?? 'N/A'}/100

${reviewContent}

---
*Built with DevLens AI Reviewer & Nvidia NIM*`;

    // Save review to DB
    await prisma.review.create({
      data: {
        pullRequestId: pr.id,
        commitId: pull_request.head.sha,
        summary: reviewContent,
        score: score,
      }
    });

    // Update PR status
    await prisma.pullRequest.update({
      where: { id: pr.id },
      data: { status: 'reviewed' }
    });

    // Post to GitHub
    await octokit.rest.issues.createComment({
      owner: repository.owner.login,
      repo: repository.name,
      issue_number: pull_request.number,
      body: finalComment,
    });

    console.log(`Review posted successfully for PR #${pull_request.number} with score ${score}`);

  } catch (error) {
    console.error('Error analyzing PR or posting review:', error);
    await prisma.pullRequest.update({
      where: { id: pr.id },
      data: { status: 'error' },
    });
  }
}

app.listen(port, () => {
  console.log(`DevLens Webhook server is listening at http://localhost:${port}`);
});
