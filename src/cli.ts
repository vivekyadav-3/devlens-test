import fs from 'fs';
import path from 'path';
import OpenAI from 'openai';
import dotenv from 'dotenv';
import { glob } from 'glob';

dotenv.config();

const openai = new OpenAI({
  apiKey: process.env.NVIDIA_API_KEY,
  baseURL: 'https://integrate.api.nvidia.com/v1',
});

async function runCliReview() {
  const targetPath = process.argv[2] || '.';
  const absolutePath = path.resolve(targetPath);

  if (!fs.existsSync(absolutePath)) {
    console.error(`Error: Path ${absolutePath} does not exist.`);
    process.exit(1);
  }

  console.log(`🔍 DevLens CLI: Auditing project at ${absolutePath}...`);

  // Find all code files (ignoring common noise)
  const files = await glob('**/*.{ts,js,py,java,cpp,go,css,html}', {
    cwd: absolutePath,
    ignore: ['**/node_modules/**', '**/.git/**', '**/dist/**', '**/build/**', '**/dev.db*'],
  });

  if (files.length === 0) {
    console.log('No supported code files found in this directory.');
    return;
  }

  console.log(`Found ${files.length} files. Preparing audit...`);

  // Collect contents (limited to keep prompt size reasonable for now)
  let combinedContent = '';
  for (const file of files.slice(0, 20)) { // Audit up to 20 files for now
    const filePath = path.join(absolutePath, file);
    const content = fs.readFileSync(filePath, 'utf-8');
    combinedContent += `\n--- File: ${file} ---\n${content}\n`;
  }

  const prompt = `
You are DevLens AI Architect. Perform a full project audit on the following files.
Focus on:
1. Architectural weaknesses.
2. Security vulnerabilities.
3. Performance bottlenecks.
4. Consistency and Best Practices.

Project Files Content:
${combinedContent}

Return a professional Audit Report in Markdown format. Include a "Total Project Quality Score" from 0-100.
`;

  console.log('Sending to Nvidia AI for analysis...');
  
  try {
    const response = await openai.chat.completions.create({
      model: 'meta/llama-3.1-70b-instruct',
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 3000,
    });

    const report = response.choices?.[0]?.message?.content;
    if (!report) {
      console.error('Failed to generate report.');
      return;
    }

    const reportPath = path.join(process.cwd(), 'devlens-report.md');
    fs.writeFileSync(reportPath, report);

    console.log(`\n✅ Audit Complete!`);
    console.log(`📄 Report saved to: ${reportPath}`);
    console.log(`-----------------------------------`);
  } catch (error) {
    console.error('Error during AI audit:', error);
  }
}

runCliReview();
