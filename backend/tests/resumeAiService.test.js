const test = require('node:test');
const assert = require('node:assert/strict');
const {
  sanitizeSkillList,
  removeRequirementTextFromSkills,
  mergeApprovedMissingSkills,
  classifySkillCategory
} = require('../src/ai/resumeAiService');
const { getThinkingConfigForModel } = require('../src/ai/geminiClient');

test('sanitizeSkillList filters filler phrases and deduplicates variants', () => {
  const result = sanitizeSkillList([
    'TypeScript',
    'typescript',
    'Material UI (MUI)',
    'material ui',
    'Next.js',
    'nextjs',
    'responsible for maintaining',
    'solutionsthe ideal candidate',
    '3 to 5 years of experience',
    'enhancing',
    'Jest',
    'React Testing Library'
  ]);

  assert.deepEqual(result, [
    'TypeScript',
    'Material UI (MUI)',
    'Next.js',
    'Jest',
    'React Testing Library'
  ]);
});

test('removeRequirementTextFromSkills preserves approved skills inside standard categories', () => {
  const resume = {
    skills: [
      { category: 'Languages', items: ['JavaScript', 'TypeScript', 'Python'] },
      { category: 'Frontend', items: ['React.js', 'Redux Toolkit'] },
      { category: 'User-Approved Job Skills', items: ['Jest'] },
      { category: 'Missing Job Requirements', items: ['5 years experience'] }
    ]
  };

  const cleaned = removeRequirementTextFromSkills(
    resume,
    'JavaScript, Python, React.js developer',
    ['TypeScript', 'Redux Toolkit', 'Jest']
  );

  assert.deepEqual(cleaned.skills, [
    { category: 'Languages', items: ['JavaScript', 'TypeScript', 'Python'] },
    { category: 'Frontend', items: ['React.js', 'Redux Toolkit'] }
  ]);
});

test('mergeApprovedMissingSkills routes skills into proper ATS categories without duplicates', () => {
  const resume = {
    skills: [
      { category: 'Languages', items: ['JavaScript', 'Python'] },
      { category: 'Frontend', items: ['React.js', 'Material UI'] },
      { category: 'Backend', items: ['Node.js', 'Express.js'] },
      { category: 'Databases & Tools', items: ['PostgreSQL', 'Git'] }
    ]
  };

  const merged = mergeApprovedMissingSkills(resume, [
    'TypeScript',
    'Material UI (MUI)',
    'Redux Toolkit',
    'Jest',
    'OAuth',
    'Linux/Unix'
  ]);

  const categories = merged.skills.map((group) => group.category);
  assert.ok(!categories.includes('User-Approved Job Skills'));

  const languages = merged.skills.find((group) => group.category === 'Languages');
  assert.deepEqual(languages.items, ['JavaScript', 'Python', 'TypeScript']);

  const frontend = merged.skills.find((group) => group.category === 'Frontend');
  assert.deepEqual(frontend.items, ['React.js', 'Material UI', 'Redux Toolkit']);

  const backend = merged.skills.find((group) => group.category === 'Backend');
  assert.deepEqual(backend.items, ['Node.js', 'Express.js', 'OAuth']);

  const testing = merged.skills.find((group) => group.category === 'Testing & Quality');
  assert.deepEqual(testing.items, ['Jest']);

  const cloudOrTools = merged.skills.find((group) => group.category === 'Cloud & DevOps');
  assert.deepEqual(cloudOrTools.items, ['Linux/Unix']);
});

test('classifySkillCategory maps common technologies to standard ATS buckets', () => {
  assert.equal(classifySkillCategory('TypeScript').category, 'Languages');
  assert.equal(classifySkillCategory('Next.js').category, 'Frontend');
  assert.equal(classifySkillCategory('OAuth').category, 'Backend');
  assert.equal(classifySkillCategory('Jest').category, 'Testing & Quality');
  assert.equal(classifySkillCategory('Docker').category, 'Cloud & DevOps');
});

test('getThinkingConfigForModel disables heavy thinking for fast JSON responses', () => {
  assert.deepEqual(getThinkingConfigForModel('gemini-3.5-flash'), { thinkingBudget: 0 });
  assert.deepEqual(getThinkingConfigForModel('gemini-3.6-flash'), { thinkingLevel: 'MINIMAL' });
  assert.equal(getThinkingConfigForModel('gemini-3.5-flash-lite'), undefined);
});
