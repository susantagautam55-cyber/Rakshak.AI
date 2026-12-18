"use strict";

const fs = require("node:fs");
const path = require("node:path");

const repositoryRoot = path.resolve(__dirname, "../../../");
const contractPath = path.join(repositoryRoot, "experiments/accident-detection/backend/safety-contract.json");

function resolveInsideRepository(relativePath) {
  const resolvedPath = path.resolve(repositoryRoot, relativePath);
  if (resolvedPath !== repositoryRoot && !resolvedPath.startsWith(`${repositoryRoot}${path.sep}`)) {
    throw new Error(`Contract path escapes repository: ${relativePath}`);
  }
  if (fs.existsSync(resolvedPath)) {
    const realRoot = fs.realpathSync(repositoryRoot);
    const realPath = fs.realpathSync(resolvedPath);
    if (realPath !== realRoot && !realPath.startsWith(`${realRoot}${path.sep}`)) {
      throw new Error(`Contract path escapes repository via symlink: ${relativePath}`);
    }
  }
  return resolvedPath;
}

function collectSourceFiles(relativePath, contract) {
  const absolutePath = resolveInsideRepository(relativePath);
  if (!fs.existsSync(absolutePath)) {
    throw new Error(`Contract source path does not exist: ${relativePath}`);
  }

  const stat = fs.statSync(absolutePath);
  if (stat.isFile()) {
    if (contract.ignoredFileNames.includes(path.basename(absolutePath))) return [];
    return contract.extensions.some((extension) => absolutePath.endsWith(extension))
      ? [absolutePath]
      : [];
  }

  if (!stat.isDirectory() || contract.ignoredDirectoryNames.includes(path.basename(absolutePath))) {
    return [];
  }

  return fs.readdirSync(absolutePath, { withFileTypes: true })
    .sort((left, right) => left.name.localeCompare(right.name))
    .flatMap((entry) => {
      const childPath = path.join(relativePath, entry.name);
      if (entry.isDirectory() && contract.ignoredDirectoryNames.includes(entry.name)) return [];
      return collectSourceFiles(childPath, contract);
    });
}

function findForbiddenMatches(contents, forbiddenPatterns) {
  const findings = [];
  for (const { id, pattern, description } of forbiddenPatterns) {
    const expression = new RegExp(pattern, "i");
    let matchedLine = false;
    contents.split(/\r?\n/).forEach((line, index) => {
      if (expression.test(line)) {
        matchedLine = true;
        findings.push({ id, description, line: index + 1 });
      }
    });
    if (!matchedLine && new RegExp(pattern, "is").test(contents)) {
      findings.push({ id, description, line: 1 });
    }
  }
  return findings;
}

function runCheck() {
  const contract = JSON.parse(fs.readFileSync(contractPath, "utf8"));
  const files = [...new Set(contract.codePaths.flatMap((sourcePath) => collectSourceFiles(sourcePath, contract)))];
  const violations = [];
  for (const key of ["codePaths", "extensions", "ignoredFileNames", "ignoredDirectoryNames", "forbiddenPatterns", "requiredMarkers"]) {
    if (!Array.isArray(contract[key])) {
      throw new Error(`Safety contract is missing required array field: ${key}`);
    }
  }

  for (const file of files) {
    const contents = fs.readFileSync(file, "utf8");
    const relativeFile = path.relative(repositoryRoot, file);
    for (const finding of findForbiddenMatches(contents, contract.forbiddenPatterns)) {
      violations.push(`${relativeFile}:${finding.line} [${finding.id}] ${finding.description}`);
    }
  }

  for (const { file, pattern } of contract.requiredMarkers) {
    const absolutePath = resolveInsideRepository(file);
    if (!fs.existsSync(absolutePath)) {
      violations.push(`${file} [required-marker] file is missing`);
      continue;
    }
    if (!new RegExp(pattern).test(fs.readFileSync(absolutePath, "utf8"))) {
      violations.push(`${file} [required-marker] expected safety marker is missing`);
    }
  }

  if (violations.length) {
    console.error("Safety contract failed:");
    for (const violation of violations) console.error(`- ${violation}`);
    return false;
  }

  console.log(`Safety contract passed (${files.length} source files checked).`);
  return true;
}

if (require.main === module && !runCheck()) {
  process.exitCode = 1;
}

module.exports = { findForbiddenMatches, runCheck };
