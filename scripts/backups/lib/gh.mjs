// GitHub Releases: مكان النسخ نفسها (مش commits، عشان تاريخ الريبو ما يتضخمش).
// كل النداءات بـfetch المدمج في Node 22 — مفيش أي حزمة خارجية في المسار ده.

const API = 'https://api.github.com';
const UPLOADS = 'https://uploads.github.com';
// كل نداء له سقف زمني: من غير `AbortSignal` الـjob ممكن يعلّق لحد timeout الـjob
// (المراجعة الموحّدة، ل-10).
const TIMEOUT_MS = 30_000;

export function gh({ token, repo }) {
  if (!token) throw new Error('GITHUB_TOKEN is required');
  if (!/^[^/]+\/[^/]+$/.test(repo ?? '')) throw new Error(`invalid repo: ${repo}`);

  async function call(url, { method = 'GET', body, headers = {}, raw = false } = {}) {
    const res = await fetch(url, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'tally-backups',
        ...(body && !raw ? { 'content-type': 'application/json' } : {}),
        ...headers,
      },
      body: body ? (raw ? body : JSON.stringify(body)) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text();
    if (!res.ok) {
      const err = new Error(`GitHub ${method} ${url} -> ${res.status}: ${text.slice(0, 600)}`);
      err.status = res.status;
      throw err;
    }
    return text ? JSON.parse(text) : null;
  }

  return {
    async listReleases() {
      const out = [];
      for (let page = 1; page <= 20; page += 1) {
        const batch = await call(`${API}/repos/${repo}/releases?per_page=100&page=${page}`);
        out.push(...batch);
        if (batch.length < 100) break;
      }
      return out.map((r) => ({
        id: r.id,
        tag: r.tag_name,
        name: r.name,
        createdAt: r.published_at ?? r.created_at,
        draft: r.draft,
        prerelease: r.prerelease,
        body: r.body ?? '',
        assets: (r.assets ?? []).map((a) => ({
          id: a.id,
          name: a.name,
          size: a.size,
          url: a.url,
          digest: a.digest ?? null,
        })),
      }));
    },

    async createRelease({ tag, name, body, targetCommitish }) {
      return call(`${API}/repos/${repo}/releases`, {
        method: 'POST',
        body: {
          tag_name: tag,
          name: name ?? tag,
          body: body ?? '',
          draft: false,
          prerelease: false,
          ...(targetCommitish ? { target_commitish: targetCommitish } : {}),
        },
      });
    },

    async uploadAsset({ releaseId, name, bytes, contentType = 'application/octet-stream' }) {
      return call(`${UPLOADS}/repos/${repo}/releases/${releaseId}/assets?name=${encodeURIComponent(name)}`, {
        method: 'POST',
        body: bytes,
        raw: true,
        headers: { 'content-type': contentType, 'content-length': String(bytes.length) },
      });
    },

    async deleteRelease(id) {
      return call(`${API}/repos/${repo}/releases/${id}`, { method: 'DELETE' });
    },

    async deleteTag(tag) {
      const res = await fetch(`${API}/repos/${repo}/git/refs/tags/${encodeURIComponent(tag)}`, {
        method: 'DELETE',
        headers: {
          authorization: `Bearer ${token}`,
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
          'user-agent': 'tally-backups',
        },
      });
      if (res.status === 404 || res.status === 422) return { deleted: false, status: res.status };
      if (!res.ok) throw new Error(`GitHub DELETE tag ${tag} -> ${res.status}`);
      return { deleted: true, status: res.status };
    },

    // الـlabel لازم يكون موجود قبل أول issue: GitHub بيرجع 422 لو مش موجود،
    // وأول تنبيه هو بالظبط اللي مش مسموح يضيع.
    async ensureLabel(name, { color = 'd93f0b', description = 'backup health alert' } = {}) {
      try {
        return await call(`${API}/repos/${repo}/labels`, {
          method: 'POST',
          body: { name, color, description },
        });
      } catch (e) {
        if (e.status === 422) return null; // موجود بالفعل
        throw e;
      }
    },

    async openIssue({ title, body, labels }) {
      return call(`${API}/repos/${repo}/issues`, {
        method: 'POST',
        body: { title, body, labels: labels ?? [] },
      });
    },

    async listIssues({ labels, state = 'open' }) {
      const q = new URLSearchParams({ state, per_page: '50' });
      if (labels) q.set('labels', labels);
      return call(`${API}/repos/${repo}/issues?${q.toString()}`);
    },

    async commentIssue(number, body) {
      return call(`${API}/repos/${repo}/issues/${number}/comments`, { method: 'POST', body: { body } });
    },

    async closeIssue(number) {
      return call(`${API}/repos/${repo}/issues/${number}`, { method: 'PATCH', body: { state: 'closed' } });
    },
  };
}
