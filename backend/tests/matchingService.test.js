const test = require('node:test');
const assert = require('node:assert/strict');
const {
  estimateMatchScore,
  extractKeywords,
  extractSupportedJobKeywords,
  extractUnsupportedJobKeywords
} = require('../src/services/matchingService');

test('extractKeywords ranks meaningful repeated terms', () => {
  const keywords = extractKeywords('React Node React MongoDB APIs and team collaboration', 3);
  assert.deepEqual(keywords, ['react', 'apis', 'collaboration']);
});

test('estimateMatchScore returns matched and missing keywords', () => {
  const result = estimateMatchScore(
    'Built React and Node applications with MongoDB.',
    'React Node MongoDB AWS Docker'
  );

  assert.equal(result.score, 60);
  assert.deepEqual([...result.matched].sort(), ['mongodb', 'node', 'react']);
  assert.deepEqual([...result.missing].sort(), ['aws', 'docker']);
});

test('extractSupportedJobKeywords excludes terms absent from the resume', () => {
  const result = extractSupportedJobKeywords(
    'Built REST APIs with Node.js and AWS Lambda.',
    'Required: Node.js, AWS, Docker, REST APIs, and Kubernetes.'
  );

  assert.ok(result.includes('nodejs'));
  assert.ok(result.includes('aws'));
  assert.ok(result.includes('rest apis'));
  assert.ok(!result.includes('docker'));
  assert.ok(!result.includes('kubernetes'));
});

test('extractUnsupportedJobKeywords returns only missing job terms', () => {
  const result = extractUnsupportedJobKeywords(
    'Built REST APIs with Node.js.',
    'Required: Node.js, AWS, Docker, REST APIs, and Kubernetes.'
  );

  assert.ok(result.includes('aws'));
  assert.ok(result.includes('docker'));
  assert.ok(result.includes('kubernetes'));
  assert.ok(!result.includes('nodejs'));
  assert.ok(!result.includes('rest apis'));
});
