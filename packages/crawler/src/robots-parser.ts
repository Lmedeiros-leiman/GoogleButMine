export type ParsedRobotsRules = {
  allows: string[];
  disallows: string[];
};

export function parseRobotsTxt(body: string, userAgent: string): ParsedRobotsRules {
  const groups = parseGroups(body);
  const ua = userAgent.toLowerCase();

  const specificGroup = groups.find((g) => g.agents.some((a) => ua.includes(a) && a !== "*"));
  if (specificGroup) {
    return { allows: specificGroup.allows, disallows: specificGroup.disallows };
  }

  const wildcardGroup = groups.find((g) => g.agents.includes("*"));
  if (wildcardGroup) {
    return { allows: wildcardGroup.allows, disallows: wildcardGroup.disallows };
  }

  return { allows: [], disallows: [] };
}

export function isPathAllowed(rules: ParsedRobotsRules, path: string): { allowed: boolean; matchedRule?: string } {
  if (rules.disallows.length === 0) {
    return { allowed: true };
  }

  let bestMatch: { pattern: string; allowed: boolean; length: number } | undefined;

  for (const pattern of rules.disallows) {
    if (pathMatches(path, pattern)) {
      const len = patternSpecificity(pattern);
      if (!bestMatch || len > bestMatch.length) {
        bestMatch = { pattern, allowed: false, length: len };
      }
    }
  }

  for (const pattern of rules.allows) {
    if (pathMatches(path, pattern)) {
      const len = patternSpecificity(pattern);
      if (!bestMatch || len > bestMatch.length) {
        bestMatch = { pattern, allowed: true, length: len };
      }
    }
  }

  if (!bestMatch) {
    return { allowed: true };
  }

  return { allowed: bestMatch.allowed, matchedRule: bestMatch.pattern };
}

type RobotsGroup = {
  agents: string[];
  allows: string[];
  disallows: string[];
};

function parseGroups(body: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | undefined;

  for (const rawLine of body.split("\n")) {
    const line = rawLine.split("#")[0]!.trim();
    if (line === "") {
      continue;
    }

    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) {
      continue;
    }

    const field = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (field === "user-agent") {
      if (current && (current.allows.length > 0 || current.disallows.length > 0)) {
        groups.push(current);
        current = undefined;
      }
      if (!current) {
        current = { agents: [], allows: [], disallows: [] };
      }
      current.agents.push(value.toLowerCase());
    } else if (field === "disallow" && current) {
      if (value !== "") {
        current.disallows.push(value);
      }
    } else if (field === "allow" && current) {
      if (value !== "") {
        current.allows.push(value);
      }
    }
  }

  if (current) {
    groups.push(current);
  }

  return groups;
}

function pathMatches(path: string, pattern: string): boolean {
  const hasEndAnchor = pattern.endsWith("$");
  const cleanPattern = hasEndAnchor ? pattern.slice(0, -1) : pattern;

  const regex = patternToRegex(cleanPattern, hasEndAnchor);
  return regex.test(path);
}

function patternToRegex(pattern: string, anchored: boolean): RegExp {
  let regexStr = "^";
  for (const char of pattern) {
    if (char === "*") {
      regexStr += ".*";
    } else if (".+?[]{}()\\^$|".includes(char)) {
      regexStr += `\\${char}`;
    } else {
      regexStr += char;
    }
  }
  if (anchored) {
    regexStr += "$";
  }
  return new RegExp(regexStr);
}

function patternSpecificity(pattern: string): number {
  return pattern.replace(/[*$]/g, "").length;
}
