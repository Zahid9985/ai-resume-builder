const STOPWORDS = new Set([
  'and', 'the', 'with', 'for', 'you', 'are', 'will', 'our', 'that', 'this', 'from',
  'have', 'has', 'into', 'using', 'work', 'team', 'role', 'job', 'your', 'their',
  'experience', 'years', 'skills', 'required', 'preferred', 'ability'
]);

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9+#.\-/\s]/g, ' ')
    .match(/[a-z][a-z0-9+#.\-/]{1,}/g)
    ?.map((token) => token.replace(/^[./-]+|[./-]+$/g, '').replace(/^-+|-+$/g, ''))
    .filter((token) => token && !STOPWORDS.has(token) && token.length > 2) || [];
}

function extractKeywords(text, limit = 40) {
  const counts = new Map();
  for (const token of tokenize(text)) {
    counts.set(token, (counts.get(token) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([keyword]) => keyword);
}

function normalizeMatchText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[_/]+/g, ' ')
    .replace(/\./g, '')
    .replace(/[^\w+.#-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function containsMatchPhrase(sourceText, phrase) {
  const source = normalizeMatchText(sourceText);
  const normalizedPhrase = normalizeMatchText(phrase);
  if (!normalizedPhrase) return false;
  return ` ${source} `.includes(` ${normalizedPhrase} `);
}

function extractJobKeywords(jobDescription, limit = 100) {
  const text = String(jobDescription || '');
  const candidates = new Map();
  const add = (value) => {
    const normalized = normalizeMatchText(value);
    if (!normalized || STOPWORDS.has(normalized) || normalized.length < 3) return;
    const tokens = normalized.split(' ').filter((token) => token.length > 2);
    if (tokens.every((token) => STOPWORDS.has(token))) return;
    const key = normalized.replace(/\b(node|react|vue|angular|spring|amazon|google|microsoft)\b/g, '$1');
    candidates.set(key, (candidates.get(key) || 0) + 1);
  };

  // Capture technical terms, frameworks, cloud platforms, languages, and acronyms.
  for (const match of text.match(/[A-Za-z][A-Za-z0-9+#.()/-]*(?:\s+[A-Za-z][A-Za-z0-9+#.()/-]*){0,2}/g) || []) {
    const cleaned = match.trim();
    if (cleaned.length >= 3) add(cleaned);
  }

  // Capture multi-word phrases that are often exact ATS keywords.
  for (const match of text.match(/\b(?:amazon web services|google cloud platform|microsoft azure|machine learning|deep learning|data structures|rest apis?|ci\/cd|test driven development|agile methodology|object oriented programming)\b/gi) || []) {
    add(match);
  }

  for (const keyword of extractKeywords(text, limit * 2)) add(keyword);

  return [...candidates.entries()]
    .filter(([keyword]) => keyword.split(' ').length <= 4)
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, limit)
    .map(([keyword]) => keyword);
}

function extractSupportedJobKeywords(resumeText, jobDescription, limit = 100) {
  return extractJobKeywords(jobDescription, limit).filter((keyword) =>
    containsMatchPhrase(resumeText, keyword)
  );
}

function extractUnsupportedJobKeywords(resumeText, jobDescription, limit = 100) {
  return extractJobKeywords(jobDescription, limit).filter((keyword) =>
    !containsMatchPhrase(resumeText, keyword)
  );
}

function estimateMatchScore(resumeText, jobDescription) {
  const jobKeywords = extractKeywords(jobDescription, 50);
  if (!jobKeywords.length) return { score: 0, matched: [], missing: [] };

  const matched = jobKeywords.filter((keyword) => containsMatchPhrase(resumeText, keyword));
  const missing = jobKeywords.filter((keyword) => !containsMatchPhrase(resumeText, keyword));
  const coverage = matched.length / jobKeywords.length;
  const score = Math.round(Math.max(0, Math.min(100, coverage * 100)));

  return { score, matched, missing };
}

module.exports = {
  tokenize,
  extractKeywords,
  normalizeMatchText,
  containsMatchPhrase,
  extractJobKeywords,
  extractSupportedJobKeywords,
  extractUnsupportedJobKeywords,
  estimateMatchScore
};
