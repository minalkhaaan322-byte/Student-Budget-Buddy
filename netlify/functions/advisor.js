const reply = (body, status = 200) => Response.json(body, { status });

export const config = { path: '/api/advisor' };

export default async function handler(req) {
  if (req.method !== 'POST') return reply({ error: 'Use POST' }, 405);
  // The name is case-sensitive. Don't read GEMINI_API_KEY: Netlify fills that with its own
  // AI Gateway credential, which Google rejects with "API key not valid".
  const key = process.env.Gemini_API_Key?.trim();
  if (!key) return reply({ error: 'Gemini_API_Key is not set' }, 500);
  const data = await req.text();
  if (data.length > 3000) return reply({ error: 'Too much data' }, 400);

  const prompt = 'You are a budgeting helper for a student in Pakistan. Using this data (PKR), ' +
    'suggest how to split the monthly budget, including savings. Percentages must total 100. ' +
    'Reply in plain text, one line per category (percent, PKR, short reason). Data: ' + data;

  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.7-flash:generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
    });
    const j = await r.json();
    if (!r.ok) return reply({ error: j.error?.message || 'Gemini error' }, r.status);
    const text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
    return reply({ text: text || 'No advice returned. Try again.' });
  } catch (e) {
    return reply({ error: 'Could not reach Gemini' }, 500);
  }
}
