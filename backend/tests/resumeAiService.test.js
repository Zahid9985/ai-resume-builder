const test = require('node:test');
const assert = require('node:assert/strict');
const {
  sanitizeSkillList,
  removeRequirementTextFromSkills,
  mergeApprovedMissingSkills,
  classifySkillCategory,
  reconcileAnalysisSkills
} = require('../src/ai/resumeAiService');
const {
  extractAtsSkillsFromText,
  isSkillSupportedInText
} = require('../src/services/atsSkillCatalog');
const {
  getThinkingConfigForModel,
  getCandidateModels,
  isTimeoutError
} = require('../src/ai/geminiClient');
const { getLaunchArgs } = require('../src/services/pdfService');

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

test('removeRequirementTextFromSkills preserves approved skills and normalized variants inside standard categories', () => {
  const resume = {
    skills: [
      { category: 'Languages', items: ['JavaScript', 'TypeScript', 'Python', 'CSS3'] },
      { category: 'Frontend', items: ['React.js', 'Redux Toolkit'] },
      { category: 'Backend', items: ['Node.js', 'REST APIs', 'Kubernetes'] },
      { category: 'User-Approved Job Skills', items: ['Jest'] },
      { category: 'Missing Job Requirements', items: ['5 years experience'] }
    ]
  };

  const cleaned = removeRequirementTextFromSkills(
    resume,
    'JavaScript, Python, React, CSS, Node, REST API developer',
    ['TypeScript', 'Redux Toolkit', 'Jest']
  );

  assert.deepEqual(cleaned.skills, [
    { category: 'Languages', items: ['JavaScript', 'TypeScript', 'Python', 'CSS3'] },
    { category: 'Frontend', items: ['React.js', 'Redux Toolkit'] },
    { category: 'Backend', items: ['Node.js', 'REST APIs'] }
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
    'Linux/Unix',
    'SDLC'
  ]);

  const categories = merged.skills.map((group) => group.category);
  assert.ok(!categories.includes('User-Approved Job Skills'));

  assert.deepEqual(
    merged.skills.find((group) => group.category === 'Languages').items,
    ['JavaScript', 'Python', 'TypeScript']
  );
  assert.deepEqual(
    merged.skills.find((group) => group.category === 'Frontend').items,
    ['React.js', 'Material UI', 'Redux Toolkit']
  );
  assert.deepEqual(
    merged.skills.find((group) => group.category === 'Backend').items,
    ['Node.js', 'Express.js', 'OAuth']
  );
  assert.deepEqual(
    merged.skills.find((group) => group.category === 'Testing & Quality').items,
    ['Jest']
  );
  assert.deepEqual(
    merged.skills.find((group) => group.category === 'Cloud & DevOps').items,
    ['Linux/Unix']
  );
  assert.deepEqual(
    merged.skills.find((group) => group.category === 'Practices & Methodologies').items,
    ['SDLC']
  );
});

test('reconcileAnalysisSkills catches JD skills omitted by AI and removes false-missing covered skills', () => {
  const resumeText = 'Built React.js, Node.js, JWT Authentication, D3.js, and Git projects.';
  const jobDescription = 'Requires React.js, TypeScript, SDLC, Debugging, Data Visualization, and Authentication.';

  const reconciled = reconcileAnalysisSkills(
    {
      matchedTechnicalSkills: ['React.js', 'Node.js'],
      missingRequiredSkills: ['TypeScript', 'Authentication', 'Data Visualization']
    },
    resumeText,
    jobDescription
  );

  assert.ok(!reconciled.missingRequiredSkills.includes('Authentication'));
  assert.ok(!reconciled.missingRequiredSkills.includes('Data Visualization'));
  assert.ok(reconciled.missingRequiredSkills.includes('TypeScript'));
  assert.ok(reconciled.missingRequiredSkills.includes('SDLC'));
  assert.ok(reconciled.missingRequiredSkills.includes('Debugging'));
});

test('atsSkillCatalog detects and matches aliases accurately', () => {
  const detected = extractAtsSkillsFromText('Must know MUI, SCSS, NextJS, OAuth 2.0, and SDLC.');
  assert.deepEqual(detected, ['SCSS/Sass', 'Next.js', 'Material UI (MUI)', 'OAuth', 'SDLC']);
  assert.equal(isSkillSupportedInText('Material UI (MUI)', 'Frontend: React.js, MUI'), true);
  assert.equal(isSkillSupportedInText('PostgreSQL', 'Database: Postgres'), true);
});

test('classifySkillCategory maps common technologies to standard ATS buckets', () => {
  assert.equal(classifySkillCategory('TypeScript').category, 'Languages');
  assert.equal(classifySkillCategory('Next.js').category, 'Frontend');
  assert.equal(classifySkillCategory('OAuth').category, 'Backend');
  assert.equal(classifySkillCategory('Jest').category, 'Testing & Quality');
  assert.equal(classifySkillCategory('Docker').category, 'Cloud & DevOps');
  assert.equal(classifySkillCategory('SDLC').category, 'Practices & Methodologies');
});

test('getThinkingConfigForModel disables heavy thinking for fast JSON responses', () => {
  assert.deepEqual(getThinkingConfigForModel('gemini-3.5-flash'), { thinkingBudget: 0 });
  assert.deepEqual(getThinkingConfigForModel('gemini-3.6-flash'), { thinkingLevel: 'MINIMAL' });
  assert.equal(getThinkingConfigForModel('gemini-3.5-flash-lite'), undefined);
});

test('getCandidateModels always includes fast fallback models without duplicates', () => {
  const models = getCandidateModels();
  assert.ok(models.includes('gemini-3.5-flash-lite'));
  assert.ok(models.includes('gemini-3.5-flash'));
  assert.equal(new Set(models).size, models.length);
});

test('isTimeoutError detects AbortError and explicit timeout errors', () => {
  assert.equal(isTimeoutError({ isTimeout: true }), true);
  assert.equal(isTimeoutError({ name: 'AbortError', message: 'This operation was aborted' }), true);
  assert.equal(isTimeoutError({ message: 'Model timed out after 25000 ms' }), true);
  assert.equal(isTimeoutError({ status: 503, message: 'Service Unavailable' }), false);
});

test('getLaunchArgs includes container-safe flags for Render', () => {
  const args = getLaunchArgs('linux');
  assert.ok(args.includes('--no-sandbox'));
  assert.ok(args.includes('--disable-setuid-sandbox'));
  assert.ok(args.includes('--disable-dev-shm-usage'));
  assert.ok(args.includes('--no-zygote'));
});
