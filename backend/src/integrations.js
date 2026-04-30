const BASE_URLS = {
  CLICKUP: "https://api.clickup.com/api/v2",
  NOTION: "https://api.notion.com/v1",
  SLACK: "https://slack.com/api",
  JIRA: "https://api.atlassian.com",
  GITHUB: "https://api.github.com",
  ASANA: "https://app.asana.com/api/1.0",
  TRELLO: "https://api.trello.com/1",
  LINEAR: "https://api.linear.app/graphql",
};

// ────────────────────────────────────────────────────────────────────────────────
// CLICKUP Integration
// ────────────────────────────────────────────────────────────────────────────────

export async function validateClickUpToken(token) {
  const res = await fetch(`${BASE_URLS.CLICKUP}/user`, {
    headers: { Authorization: token.trim() },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`ClickUp auth failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

export async function fetchClickUpTeams(token) {
  const res = await fetch(`${BASE_URLS.CLICKUP}/team`, {
    headers: { Authorization: token.trim() },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`ClickUp teams failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

export async function fetchTeamTasks(token, teamId, page = 0) {
  const url = `${BASE_URLS.CLICKUP}/team/${teamId}/task?page=${page}&include_closed=false`;
  const res = await fetch(url, {
    headers: { Authorization: token.trim() },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`ClickUp tasks failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

export function mapClickUpStatus(statusObj) {
  if (!statusObj) return "TODO";
  const s = String(statusObj.status || statusObj.type || statusObj || "").toLowerCase();
  if (s.includes("complete") || s === "closed") return "DONE";
  if (s.includes("progress")) return "IN_PROGRESS";
  return "TODO";
}

export function mapClickUpPriority(p) {
  if (p == null) return "MEDIUM";
  const v = typeof p === "object" && p?.priority != null ? p.priority : p;
  const n = Number(v);
  if (Number.isFinite(n)) {
    if (n >= 4) return "CRITICAL";
    if (n === 3) return "HIGH";
    if (n === 2) return "MEDIUM";
    if (n === 1) return "LOW";
  }
  const str = String(v || "").toLowerCase();
  if (str.includes("urgent")) return "CRITICAL";
  if (str.includes("high")) return "HIGH";
  if (str.includes("low")) return "LOW";
  return "MEDIUM";
}

export function dueDateFromClickUp(ms) {
  if (!ms) return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const n = Number(ms);
  if (Number.isFinite(n) && n > 1e12) return new Date(n);
  if (Number.isFinite(n) && n > 1e9) return new Date(n * 1000);
  return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
}

// ────────────────────────────────────────────────────────────────────────────────
// NOTION Integration
// ────────────────────────────────────────────────────────────────────────────────

export async function validateNotionToken(token) {
  const res = await fetch(`${BASE_URLS.NOTION}/users/me`, {
    headers: {
      Authorization: `Bearer ${token.trim()}`,
      "Notion-Version": "2022-06-28",
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Notion auth failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

export async function fetchNotionDatabases(token) {
  const res = await fetch(`${BASE_URLS.NOTION}/search`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token.trim()}`,
      "Notion-Version": "2022-06-28",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      filter: { property: "object", value: "database" },
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Notion databases failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

export async function fetchNotionPages(token, databaseId) {
  const res = await fetch(`${BASE_URLS.NOTION}/databases/${databaseId}/query`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token.trim()}`,
      "Notion-Version": "2022-06-28",
      "Content-Type": "application/json",
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Notion pages failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

// ────────────────────────────────────────────────────────────────────────────────
// SLACK Integration
// ────────────────────────────────────────────────────────────────────────────────

export async function validateSlackToken(token) {
  const res = await fetch(`${BASE_URLS.SLACK}/auth.test`, {
    headers: { Authorization: `Bearer ${token.trim()}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Slack auth failed: ${res.status} ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  if (!data.ok) {
    throw new Error(`Slack auth failed: ${data.error}`);
  }
  return data;
}

export async function fetchSlackChannels(token) {
  const res = await fetch(`${BASE_URLS.SLACK}/conversations.list`, {
    headers: { Authorization: `Bearer ${token.trim()}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Slack channels failed: ${res.status} ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  if (!data.ok) {
    throw new Error(`Slack channels failed: ${data.error}`);
  }
  return data;
}

// ────────────────────────────────────────────────────────────────────────────────
// JIRA Integration
// ────────────────────────────────────────────────────────────────────────────────

export async function validateJiraToken(domain, email, apiToken) {
  const auth = Buffer.from(`${email}:${apiToken}`).toString("base64");
  const res = await fetch(`https://${domain}.atlassian.net/rest/api/3/myself`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Jira auth failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

export async function fetchJiraProjects(domain, email, apiToken) {
  const auth = Buffer.from(`${email}:${apiToken}`).toString("base64");
  const res = await fetch(`https://${domain}.atlassian.net/rest/api/3/project`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Jira projects failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

export async function fetchJiraIssues(domain, email, apiToken, projectKey) {
  const auth = Buffer.from(`${email}:${apiToken}`).toString("base64");
  const res = await fetch(
    `https://${domain}.atlassian.net/rest/api/3/search?jql=project=${projectKey}&maxResults=100`,
    {
      headers: { Authorization: `Basic ${auth}` },
    }
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Jira issues failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

// ────────────────────────────────────────────────────────────────────────────────
// GITHUB Integration
// ────────────────────────────────────────────────────────────────────────────────

export async function validateGitHubToken(token) {
  const res = await fetch(`${BASE_URLS.GITHUB}/user`, {
    headers: {
      Authorization: `token ${token.trim()}`,
      Accept: "application/vnd.github.v3+json",
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub auth failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

export async function fetchGitHubRepos(token) {
  const res = await fetch(`${BASE_URLS.GITHUB}/user/repos?per_page=100`, {
    headers: {
      Authorization: `token ${token.trim()}`,
      Accept: "application/vnd.github.v3+json",
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub repos failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

export async function fetchGitHubIssues(token, owner, repo) {
  const res = await fetch(`${BASE_URLS.GITHUB}/repos/${owner}/${repo}/issues?per_page=100&state=open`, {
    headers: {
      Authorization: `token ${token.trim()}`,
      Accept: "application/vnd.github.v3+json",
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub issues failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

// ────────────────────────────────────────────────────────────────────────────────
// ASANA Integration
// ────────────────────────────────────────────────────────────────────────────────

export async function validateAsanaToken(token) {
  const res = await fetch(`${BASE_URLS.ASANA}/users/me`, {
    headers: { Authorization: `Bearer ${token.trim()}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Asana auth failed: ${res.status} ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  return data.data;
}

export async function fetchAsanaWorkspaces(token) {
  const res = await fetch(`${BASE_URLS.ASANA}/workspaces`, {
    headers: { Authorization: `Bearer ${token.trim()}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Asana workspaces failed: ${res.status} ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  return data.data;
}

export async function fetchAsanaTasks(token, workspaceId) {
  const res = await fetch(`${BASE_URLS.ASANA}/tasks?workspace=${workspaceId}&opt_fields=name,completed,due_on`, {
    headers: { Authorization: `Bearer ${token.trim()}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Asana tasks failed: ${res.status} ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  return data.data;
}

// ────────────────────────────────────────────────────────────────────────────────
// TRELLO Integration
// ────────────────────────────────────────────────────────────────────────────────

export async function validateTrelloToken(apiKey, token) {
  const res = await fetch(`${BASE_URLS.TRELLO}/members/me?key=${apiKey}&token=${token}`);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Trello auth failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

export async function fetchTrelloBoards(apiKey, token) {
  const res = await fetch(`${BASE_URLS.TRELLO}/members/me/boards?key=${apiKey}&token=${token}`);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Trello boards failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

export async function fetchTrelloCards(apiKey, token, boardId) {
  const res = await fetch(`${BASE_URLS.TRELLO}/boards/${boardId}/cards?key=${apiKey}&token=${token}`);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Trello cards failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

// ────────────────────────────────────────────────────────────────────────────────
// LINEAR Integration
// ────────────────────────────────────────────────────────────────────────────────

export async function validateLinearToken(token) {
  const query = `query { viewer { id name email } }`;
  const res = await fetch(BASE_URLS.LINEAR, {
    method: "POST",
    headers: {
      Authorization: token.trim(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Linear auth failed: ${res.status} ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  if (data.errors) {
    throw new Error(`Linear auth failed: ${JSON.stringify(data.errors)}`);
  }
  return data.data.viewer;
}

export async function fetchLinearIssues(token) {
  const query = `query {
    issues(first: 100, filter: { state: { type: { nin: ["completed", "canceled"] } } }) {
      nodes {
        id
        title
        priority
        dueDate
        state { name }
      }
    }
  }`;
  const res = await fetch(BASE_URLS.LINEAR, {
    method: "POST",
    headers: {
      Authorization: token.trim(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Linear issues failed: ${res.status} ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  if (data.errors) {
    throw new Error(`Linear issues failed: ${JSON.stringify(data.errors)}`);
  }
  return data.data.issues.nodes;
}

// ────────────────────────────────────────────────────────────────────────────────
// Generic Integration Validator
// ────────────────────────────────────────────────────────────────────────────────

export async function validateIntegration(provider, credentials) {
  switch (provider.toUpperCase()) {
    case "CLICKUP":
      return validateClickUpToken(credentials.apiToken);
    case "NOTION":
      return validateNotionToken(credentials.apiToken);
    case "SLACK":
      return validateSlackToken(credentials.apiToken);
    case "JIRA":
      return validateJiraToken(credentials.domain, credentials.email, credentials.apiToken);
    case "GITHUB":
      return validateGitHubToken(credentials.apiToken);
    case "ASANA":
      return validateAsanaToken(credentials.apiToken);
    case "TRELLO":
      return validateTrelloToken(credentials.apiKey, credentials.apiToken);
    case "LINEAR":
      return validateLinearToken(credentials.apiToken);
    default:
      throw new Error(`Unsupported integration provider: ${provider}`);
  }
}
