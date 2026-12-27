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
      const MAX_PAGES = 20;
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const batch = await call(`${API}/repos/${repo}/releases?per_page=100&page=${page}`);
        out.push(...batch);
        if (batch.length < 100) break;
        // صفحة أخيرة مليانة = فيه صفحات ما اتقرتش. السكوت هنا معناه إن التقليم
        // بيخطط على قايمة ناقصة (م-8، مراجعة ميوز).
        if (page === MAX_PAGES) {
          throw new Error(`release list truncated at ${MAX_PAGES * 100} releases; raise the page cap before pruning`);
        }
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
          label: a.label ?? null,
          digest: a.digest ?? null,
        })),
      }));
    },

    async createRelease({ tag, name, body, draft = false, targetCommitish }) {
      return call(`${API}/repos/${repo}/releases`, {
        method: 'POST',
        body: {
          tag_name: tag,
          name: name ?? tag,
          body: body ?? '',
          draft,
          prerelease: false,
          ...(targetCommitish ? { target_commitish: targetCommitish } : {}),
        },
      });
    },

    // النشر بعد رفع الأصول التلاتة (م-2): المسودة ما بتظهرش في القائمة العادية
    // ولا بتاخد خانة في التقليم.
    async publishRelease(id) {
      return call(`${API}/repos/${repo}/releases/${id}`, { method: 'PATCH', body: { draft: false } });
    },

    // وسم أصل بحالة الحجر: GitHub بيدعم label على الأصل نفسه.
    async labelAsset(assetId, label) {
      return call(`${API}/repos/${repo}/releases/assets/${assetId}`, { method: 'PATCH', body: { label } });
    },

    // كتابة ملف على فرع `reports` في ريبو النسخ (تقرير الحجر الأسبوعي).
    async putFileOnBranch({ branch, filePath, content, message }) {
      // الفرع بيتعمل من main أول مرة، وبعدها الكتابة بتحدّث الملف اللي عليه.
      await call(`${API}/repos/${repo}/git/ref/heads/${branch}`).catch(async (e) => {
        if (e.status !== 404) throw e;
        const head = await call(`${API}/repos/${repo}/git/ref/heads/main`);
        await call(`${API}/repos/${repo}/git/refs`, {
          method: 'POST',
          body: { ref: `refs/heads/${branch}`, sha: head.object.sha },
        });
      });
      const existing = await call(
        `${API}/repos/${repo}/contents/${encodeURIComponent(filePath)}?ref=${encodeURIComponent(branch)}`,
      ).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
      return call(`${API}/repos/${repo}/contents/${encodeURIComponent(filePath)}`, {
        method: 'PUT',
        body: {
          message,
          content: Buffer.from(content, 'utf8').toString('base64'),
          branch,
          ...(existing?.sha ? { sha: existing.sha } : {}),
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
