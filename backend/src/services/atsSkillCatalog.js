const { normalizeMatchText } = require('./matchingService');

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildTermRegex(term) {
  const escaped = escapeRegex(term).replace(/\s+/g, '\\s+');
  return new RegExp(`(?<![a-z0-9+#])${escaped}(?![a-z0-9+#])`, 'i');
}

// Each entry defines a canonical ATS skill name, match patterns for detecting it in text,
// and optional impliedBy patterns (specific tools in a resume that already satisfy the concept).
const RAW_SKILL_CATALOG = [
  // Languages
  { name: 'JavaScript', terms: ['javascript', 'ecmascript', 'es6'] },
  { name: 'TypeScript', terms: ['typescript'] },
  { name: 'Python', terms: ['python'] },
  { name: 'Java', terms: ['java'] },
  { name: 'C++', terms: ['c++'] },
  { name: 'C#', terms: ['c#', 'csharp'] },
  { name: 'Golang', terms: ['golang', 'go language'] },
  { name: 'Rust', terms: ['rust'] },
  { name: 'Ruby', terms: ['ruby'] },
  { name: 'PHP', terms: ['php'] },
  { name: 'Swift', terms: ['swift'] },
  { name: 'Kotlin', terms: ['kotlin'] },
  { name: 'Scala', terms: ['scala'] },
  { name: 'SQL', terms: ['sql'], impliedBy: ['postgresql', 'mysql', 'sqlite', 'sql server'] },
  { name: 'HTML5', terms: ['html5', 'html'] },
  { name: 'CSS3', terms: ['css3', 'css'] },
  { name: 'SCSS/Sass', terms: ['scss/sass', 'scss', 'sass'] },
  { name: 'Less', terms: ['less'] },
  { name: 'GraphQL', terms: ['graphql'] },

  // Frontend
  { name: 'React.js', terms: ['react.js', 'reactjs', 'react'] },
  { name: 'Next.js', terms: ['next.js', 'nextjs'] },
  { name: 'Vue.js', terms: ['vue.js', 'vuejs', 'vue'] },
  { name: 'Nuxt.js', terms: ['nuxt.js', 'nuxtjs', 'nuxt'] },
  { name: 'Angular', terms: ['angular', 'angularjs'] },
  { name: 'Svelte', terms: ['svelte', 'sveltekit'] },
  { name: 'Redux Toolkit', terms: ['redux toolkit'] },
  { name: 'Redux Persist', terms: ['redux persist'] },
  { name: 'Redux', terms: ['redux'], impliedBy: ['redux toolkit', 'redux persist'] },
  { name: 'Zustand', terms: ['zustand'] },
  { name: 'MobX', terms: ['mobx'] },
  { name: 'Material UI (MUI)', terms: ['material ui (mui)', 'material ui', 'material-ui', 'mui'] },
  { name: 'Tailwind CSS', terms: ['tailwind css', 'tailwindcss', 'tailwind'] },
  { name: 'Bootstrap', terms: ['bootstrap'] },
  { name: 'Chakra UI', terms: ['chakra ui'] },
  { name: 'Ant Design', terms: ['ant design', 'antd'] },
  { name: 'shadcn/ui', terms: ['shadcn/ui', 'shadcn'] },
  { name: 'D3.js', terms: ['d3.js', 'd3js', 'd3'] },
  { name: 'Chart.js', terms: ['chart.js', 'chartjs'] },
  { name: 'Three.js', terms: ['three.js', 'threejs'] },
  { name: 'Webpack', terms: ['webpack'] },
  { name: 'Vite', terms: ['vite'] },
  { name: 'jQuery', terms: ['jquery'] },
  { name: 'State Management', terms: ['state management'], impliedBy: ['redux', 'redux toolkit', 'zustand', 'mobx'] },
  { name: 'Data Visualization', terms: ['data visualization', 'data visualization libraries'], impliedBy: ['d3.js', 'd3js', 'chart.js', 'recharts', 'tableau', 'power bi'] },
  { name: 'Responsive Design', terms: ['responsive design', 'responsive web design', 'responsive ui'] },
  { name: 'Web Accessibility (WCAG)', terms: ['wcag', 'web accessibility', 'accessibility'] },

  // Backend & APIs
  { name: 'Node.js', terms: ['node.js', 'nodejs'] },
  { name: 'Express.js', terms: ['express.js', 'expressjs', 'express'] },
  { name: 'NestJS', terms: ['nestjs'] },
  { name: 'FastAPI', terms: ['fastapi'] },
  { name: 'Django', terms: ['django'] },
  { name: 'Flask', terms: ['flask'] },
  { name: 'Spring Boot', terms: ['spring boot', 'spring framework'] },
  { name: 'Ruby on Rails', terms: ['ruby on rails', 'rails'] },
  { name: 'ASP.NET', terms: ['asp.net', '.net core', '.net'] },
  { name: 'Laravel', terms: ['laravel'] },
  { name: 'REST APIs', terms: ['rest apis', 'rest api', 'restful apis', 'restful api', 'restful'] },
  { name: 'gRPC', terms: ['grpc'] },
  { name: 'WebSockets', terms: ['websockets', 'websocket', 'socket.io'] },
  { name: 'Microservices', terms: ['microservices', 'microservice architecture'] },
  { name: 'JWT Authentication', terms: ['jwt authentication', 'jwt', 'json web token', 'json web tokens'] },
  { name: 'OAuth', terms: ['oauth 2.0', 'oauth2', 'oauth'] },
  { name: 'OpenID Connect', terms: ['openid connect', 'oidc'] },
  { name: 'SAML', terms: ['saml'] },
  { name: 'Role-Based Access Control (RBAC)', terms: ['role-based access control', 'rbac'] },
  { name: 'Authentication', terms: ['authentication'], impliedBy: ['jwt', 'oauth', 'oidc', 'saml'] },
  { name: 'Asynchronous Programming', terms: ['asynchronous programming', 'asynchronous', 'async/await'] },
  { name: 'API Integration', terms: ['api integration', 'third-party integration', 'third-party integrations'] },
  { name: 'Apache Kafka', terms: ['apache kafka', 'kafka'] },
  { name: 'RabbitMQ', terms: ['rabbitmq'] },

  // Testing & Quality
  { name: 'Jest', terms: ['jest'] },
  { name: 'React Testing Library', terms: ['react testing library'] },
  { name: 'Vitest', terms: ['vitest'] },
  { name: 'Cypress', terms: ['cypress'] },
  { name: 'Playwright', terms: ['playwright'] },
  { name: 'Selenium', terms: ['selenium'] },
  { name: 'Mocha', terms: ['mocha'] },
  { name: 'Chai', terms: ['chai'] },
  { name: 'PyTest', terms: ['pytest'] },
  { name: 'JUnit', terms: ['junit'] },
  { name: 'Postman', terms: ['postman'] },
  { name: 'Unit Testing', terms: ['unit testing', 'unit tests'] },
  { name: 'Integration Testing', terms: ['integration testing', 'integration tests'] },
  { name: 'End-to-End Testing', terms: ['end-to-end testing', 'e2e testing'] },
  { name: 'Test-Driven Development (TDD)', terms: ['test-driven development', 'test driven development', 'tdd'] },
  { name: 'Debugging', terms: ['debugging', 'debug'] },
  { name: 'Troubleshooting', terms: ['troubleshooting', 'troubleshoot'] },

  // Databases & ORMs
  { name: 'PostgreSQL', terms: ['postgresql', 'postgres'] },
  { name: 'MySQL', terms: ['mysql'] },
  { name: 'SQLite', terms: ['sqlite'] },
  { name: 'MongoDB', terms: ['mongodb', 'mongo'] },
  { name: 'Redis', terms: ['redis'] },
  { name: 'DynamoDB', terms: ['dynamodb'] },
  { name: 'Cassandra', terms: ['cassandra'] },
  { name: 'Elasticsearch', terms: ['elasticsearch'] },
  { name: 'Firebase', terms: ['firebase'] },
  { name: 'Supabase', terms: ['supabase'] },
  { name: 'Prisma', terms: ['prisma'] },
  { name: 'TypeORM', terms: ['typeorm'] },
  { name: 'Sequelize', terms: ['sequelize'] },
  { name: 'Mongoose', terms: ['mongoose'] },
  { name: 'SQL Server', terms: ['sql server', 'mssql'] },

  // Cloud, OS & DevOps
  { name: 'AWS', terms: ['aws', 'amazon web services'] },
  { name: 'Microsoft Azure', terms: ['microsoft azure', 'azure'] },
  { name: 'Google Cloud Platform (GCP)', terms: ['google cloud platform', 'google cloud', 'gcp'] },
  { name: 'Docker', terms: ['docker'] },
  { name: 'Kubernetes', terms: ['kubernetes', 'k8s'] },
  { name: 'Terraform', terms: ['terraform'] },
  { name: 'Ansible', terms: ['ansible'] },
  { name: 'Jenkins', terms: ['jenkins'] },
  { name: 'GitHub Actions', terms: ['github actions'] },
  { name: 'GitLab CI', terms: ['gitlab ci'] },
  { name: 'CI/CD', terms: ['ci/cd', 'cicd', 'continuous integration', 'continuous deployment'] },
  { name: 'Nginx', terms: ['nginx'] },
  { name: 'Linux/Unix', terms: ['linux/unix shell commands', 'linux/unix', 'linux', 'unix'] },
  { name: 'Shell Scripting', terms: ['shell commands', 'shell scripting', 'bash'] },
  { name: 'Vercel', terms: ['vercel'] },
  { name: 'Netlify', terms: ['netlify'] },
  { name: 'Heroku', terms: ['heroku'] },
  { name: 'Cloudflare', terms: ['cloudflare'] },
  { name: 'Git', terms: ['git'] },
  { name: 'GitHub', terms: ['github'] },
  { name: 'GitLab', terms: ['gitlab'] },
  { name: 'Bitbucket', terms: ['bitbucket'] },
  { name: 'Version Control', terms: ['version control', 'code repositories'], impliedBy: ['git', 'github', 'gitlab', 'bitbucket'] },

  // Methodologies, Security & Core Practices
  { name: 'SDLC', terms: ['sdlc', 'software development lifecycle', 'software development life cycle'] },
  { name: 'Agile', terms: ['agile methodology', 'agile'] },
  { name: 'Scrum', terms: ['scrum'] },
  { name: 'Object-Oriented Programming (OOP)', terms: ['object-oriented programming', 'object oriented programming', 'oop'] },
  { name: 'System Design', terms: ['system design', 'software architecture'] },
  { name: 'Data Structures & Algorithms', terms: ['data structures', 'algorithms'] },
  { name: 'Cybersecurity', terms: ['cybersecurity', 'cyber security', 'application security', 'web security'] },
  { name: 'OWASP', terms: ['owasp'] },
  { name: 'Performance Optimization', terms: ['performance optimization', 'optimization techniques'] },
  { name: 'Technical Documentation', terms: ['technical documentation'] },
  { name: 'Requirement Analysis', terms: ['requirement analysis', 'requirements analysis'] },
  { name: 'Jira', terms: ['jira'] },
  { name: 'Figma', terms: ['figma'] }
];

const SKILL_CATALOG = RAW_SKILL_CATALOG.map((entry) => ({
  name: entry.name,
  terms: entry.terms,
  regexes: entry.terms.map(buildTermRegex),
  impliedRegexes: (entry.impliedBy || []).map(buildTermRegex)
}));

function matchesCatalogEntry(text, entry, allowImplied = false) {
  const source = String(text || '');
  if (entry.regexes.some((re) => re.test(source))) return true;
  if (allowImplied && entry.impliedRegexes.some((re) => re.test(source))) return true;
  return false;
}

function extractAtsSkillsFromText(text) {
  const source = String(text || '');
  const detected = [];
  for (const entry of SKILL_CATALOG) {
    if (matchesCatalogEntry(source, entry, false)) {
      detected.push(entry.name);
    }
  }
  return detected;
}

function findCatalogEntryForSkill(skill) {
  const norm = normalizeMatchText(skill);
  if (!norm) return null;
  for (const entry of SKILL_CATALOG) {
    if (normalizeMatchText(entry.name) === norm) return entry;
    if (entry.regexes.some((re) => re.test(skill))) return entry;
  }
  return null;
}

function isSkillSupportedInText(skill, text) {
  const source = String(text || '');
  if (!source || !skill) return false;
  const entry = findCatalogEntryForSkill(skill);
  if (entry && matchesCatalogEntry(source, entry, true)) {
    return true;
  }
  const normSkill = normalizeMatchText(skill);
  const normSource = normalizeMatchText(source);
  return Boolean(normSkill && ` ${normSource} `.includes(` ${normSkill} `));
}

module.exports = {
  SKILL_CATALOG,
  extractAtsSkillsFromText,
  findCatalogEntryForSkill,
  isSkillSupportedInText
};
