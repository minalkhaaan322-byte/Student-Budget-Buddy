const reply = (body, status = 200) => Response.json(body, { status });

export const config = { path: '/api/advisor' };

const MAX_QUESTION = 500;

// Instructions for free-form questions. The question itself goes in the user turn.
const chatRules = figures => 'You are a friendly budgeting helper for a student in Pakistan. ' +
  'Answer the question using the figures below (PKR, current month) where they are relevant. ' +
  'A null figure means the student has not entered it, so never guess it. ' +
  'If the question is not about money, budgeting or student life, say briefly that you can only help with those. ' +
  'Reply in the language of the question: Urdu script for a question in Urdu script, ' +
  'Urdu in Latin letters for a question in Roman Urdu, English for a question in English. ' +
  'Keep it short and practical, in plain text without Markdown. ' +
  'Today is ' + new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }) + '. Figures: ' + JSON.stringify(figures);

export default async function handler(req) {
  if (req.method !== 'POST') return reply({ error: 'Use POST' }, 405);
  // The name is case-sensitive. Don't read GEMINI_API_KEY: Netlify fills that with its own
  // AI Gateway credential, which Google rejects with "API key not valid".
  const key = process.env.Gemini_API_Key?.trim();
  if (!key) return reply({ error: 'Gemini_API_Key is not set' }, 500);
  const data = await req.text();
  if (data.length > 3000) return reply({ error: 'Too much data' }, 400);

  let body;
  try { body = JSON.parse(data); } catch (e) { return reply({ error: 'Invalid request' }, 400); }
  // No question means the "Get advice" button: suggest a budget split instead.
  const isChat = body?.question !== undefined;
  const question = typeof body?.question === 'string' ? body.question.trim() : '';
  if (isChat && !question) return reply({ error: 'Type a question first.' }, 400);
  if (question.length > MAX_QUESTION) return reply({ error: 'Keep your question under ' + MAX_QUESTION + ' characters.' }, 400);

  const prompt = 'You are a budgeting helper for a student in Pakistan. Using this data (PKR), ' +
    'suggest how to split the monthly budget, including savings. Percentages must total 100. ' +
    'Reply in plain text, one line per category (percent, PKR, short reason). Data: ' + data;

  const { question: _, ...figures } = body || {};
  const payload = isChat
    ? { systemInstruction: { parts: [{ text: chatRules(figures) }] }, contents: [{ role: 'user', parts: [{ text: question }] }] }
    : { contents: [{ parts: [{ text: prompt }] }] };

  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.7-flash:generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(payload)
    });
    const j = await r.json();
    if (!r.ok) return reply({ error: j.error?.message || 'Gemini error' }, r.status);
    const text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
    if (isChat && !text) return reply({ error: 'Gemini did not return an answer. Try rewording your question.' }, 502);
    return reply({ text: text || 'No advice returned. Try again.' });
  } catch (e) {
    return reply({ error: 'Could not reach Gemini' }, 500);
  }
}
