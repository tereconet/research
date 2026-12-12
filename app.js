/**
 * ============================================================================
 * TERECONET RESEARCH COLLABORATION PORTAL (TRCP) — v3.0 LIVE IN-PLACE UPGRADE
 * Stage 3 of 3: Complete Drop-In Frontend State Machine (app.js)
 * ============================================================================
 * LIVE UPGRADE NOTES:
 * 1. If you already pasted your deployed Apps Script `/exec` URL into your
 *    existing live `app.js`, paste that same `/exec` URL into `DEFAULT_API_URL`
 *    right below before replacing `app.js` on GitHub Pages.
 * 2. Active user sessions (`TRCP_SESSION_TOKEN`) and runtime URL/Client ID
 *    overrides from v1/v2 are automatically migrated to `trcp_v1_*` keys so
 *    nobody gets logged out during the upgrade!
 * ============================================================================
 */

const DEFAULT_API_URL = 'https://script.google.com/macros/s/AKfycbxF1UV4W6s8U1Ygtq4otYSv8BJqRO-JEE8lZrUZMVDdBRKR-IOrj4GgReZvkhnAjzKsfw/exec';
const DEFAULT_GOOGLE_CLIENT_ID = '483445994078-gc72alt4ie76m385ehkvi9k08d34aq0p.apps.googleusercontent.com';

const STORAGE_KEYS = {
  API_URL: 'trcp_v1_api_url_override',
  CLIENT_ID: 'trcp_v1_client_id_override',
  SESSION_TOKEN: 'trcp_v1_session_token',
  DRAFT_PREFIX: 'trcp_v1_draft_',
  LEGACY_API_URL: 'TRCP_API_URL_OVERRIDE',
  LEGACY_CLIENT_ID: 'TRCP_CLIENT_ID_OVERRIDE',
  LEGACY_SESSION_TOKEN: 'TRCP_SESSION_TOKEN'
};

// Seamless non-disruptive localStorage migration from v1/v2 -> trcp_v1_
(function migrateLegacyStorage() {
  try {
    if (!localStorage.getItem(STORAGE_KEYS.SESSION_TOKEN) && localStorage.getItem(STORAGE_KEYS.LEGACY_SESSION_TOKEN)) {
      localStorage.setItem(STORAGE_KEYS.SESSION_TOKEN, localStorage.getItem(STORAGE_KEYS.LEGACY_SESSION_TOKEN));
    }
    if (!localStorage.getItem(STORAGE_KEYS.API_URL) && localStorage.getItem(STORAGE_KEYS.LEGACY_API_URL)) {
      localStorage.setItem(STORAGE_KEYS.API_URL, localStorage.getItem(STORAGE_KEYS.LEGACY_API_URL));
    }
    if (!localStorage.getItem(STORAGE_KEYS.CLIENT_ID) && localStorage.getItem(STORAGE_KEYS.LEGACY_CLIENT_ID)) {
      localStorage.setItem(STORAGE_KEYS.CLIENT_ID, localStorage.getItem(STORAGE_KEYS.LEGACY_CLIENT_ID));
    }
  } catch (e) {}
})();

const FALLBACK_CREDIT_ROLES = [
  'Conceptualization',
  'Data curation',
  'Formal analysis',
  'Funding acquisition',
  'Investigation',
  'Methodology',
  'Project administration',
  'Resources',
  'Software',
  'Supervision',
  'Validation',
  'Visualization',
  'Writing – original draft',
  'Writing – review & editing'
];

const FALLBACK_STAGES = [
  '1. Ideation & Literature',
  '2. Internal Peer Review',
  '3. Funding Application',
  '4. Active Execution',
  '5. Publication Pipeline',
  '6. Completed / Dismissed'
];

/* ==========================================================================
 * CENTRAL APPLICATION STATE
 * ========================================================================== */
const STATE = {
  apiUrl: DEFAULT_API_URL || localStorage.getItem(STORAGE_KEYS.API_URL) || '',
  sessionToken: localStorage.getItem(STORAGE_KEYS.SESSION_TOKEN) || '',
  currentView: 'overview',
  currentProjectTab: 'roster',
  currentAdminTab: 'users',

  // Public bootstrap data
  publicOverview: null,
  publicResearchers: [],
  creditRoles: FALLBACK_CREDIT_ROLES,
  projectStages: FALLBACK_STAGES,

  // Authenticated workspace data
  user: null,
  permissions: {
    isGlobalAdmin: false,
    isGroupLeader: false,
    ledGroupIds: [],
    pendingApprovalCount: 0
  },
  pendingGroupInvites: [],
  pendingProjectInvites: [],
  myDomainRequests: [],
  myGroupStatusMap: {},
  myGroups: [],
  manageableGroups: [],
  myProjects: [],
  myReviewAssignments: [],
  leaderUserDirectory: [],
  adminSettings: null,
  mailQuotaRemaining: null,

  // Active sub-views
  activeProjectDetail: null,
  activeManagedDomainDetail: null,
  openReviewCalls: [],
  adminAllUsers: [],
  adminAuditLogs: []
};

/* ==========================================================================
 * INITIALIZATION & NAVIGATION
 * ========================================================================== */
document.addEventListener('DOMContentLoaded', () => {
  bindStaticEvents();
  bootPortal();
});

async function bootPortal() {
  const loader = el('initialLoader');
  const urlParams = new URLSearchParams(window.location.search);
  const forceRefresh = urlParams.get('refresh') === '1';

  if (!STATE.apiUrl) {
    loader.classList.add('hidden');
    el('apiSetupBanner').classList.remove('hidden');
    el('btnApiConfig').classList.remove('hidden');
    renderFallbackEmptyPublic();
    switchView('overview');
    return;
  }

  el('apiSetupBanner').classList.add('hidden');
  if (!DEFAULT_API_URL) {
    el('btnApiConfig').classList.remove('hidden');
  }

  loader.classList.remove('hidden');
  try {
    await loadPublicBootstrap(forceRefresh);
    if (STATE.sessionToken) {
      await loadAuthenticatedWorkspace(true);
    }
  } catch (err) {
    showToast(err.message || 'Unable to reach backend API.', 'error');
    if (!DEFAULT_API_URL) el('apiSetupBanner').classList.remove('hidden');
  } finally {
    loader.classList.add('hidden');
    const hashView = (window.location.hash || '').replace('#', '').trim();
    const validViews = ['overview', 'domains', 'news', 'researchers', 'workspace', 'reviews', 'domainAdmin', 'globalAdmin'];
    if (validViews.includes(hashView) && (STATE.user || ['overview', 'domains', 'news', 'researchers'].includes(hashView))) {
      switchView(hashView);
    } else {
      switchView('overview');
    }
  }
}

function bindStaticEvents() {
  document.querySelectorAll('.nav-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-view');
      if (target) switchView(target);
    });
  });

  document.querySelectorAll('[data-goto-view]').forEach(btn => {
    btn.addEventListener('click', () => switchView(btn.getAttribute('data-goto-view')));
  });

  el('brandHomeLink').addEventListener('click', (e) => {
    e.preventDefault();
    switchView('overview');
  });

  el('btnApiConfig').addEventListener('click', () => {
    el('inputRuntimeApiUrl').value = STATE.apiUrl;
    el('apiSetupBanner').classList.toggle('hidden');
  });

  el('btnSaveRuntimeApiUrl').addEventListener('click', async () => {
    const url = el('inputRuntimeApiUrl').value.trim();
    if (!url.startsWith('https://script.google.com/')) {
      showToast('Please paste a valid Google Apps Script /exec Web App URL.', 'error');
      return;
    }
    localStorage.setItem(STORAGE_KEYS.API_URL, url);
    localStorage.setItem(STORAGE_KEYS.LEGACY_API_URL, url);
    STATE.apiUrl = url;
    showToast('Connecting to backend…');
    await bootPortal();
  });

  // Auth & Profile Buttons
  el('btnOpenSignIn').addEventListener('click', openSignInModal);
  el('btnOpenMyProfile').addEventListener('click', () => openProfileModal(false));
  el('btnWorkspaceEditProfile').addEventListener('click', () => openProfileModal(false));
  el('btnSideEditProfile').addEventListener('click', () => openProfileModal(false));
  el('btnSignOut').addEventListener('click', handleSignOut);
  el('btnRefreshWorkspace').addEventListener('click', async () => {
    await loadPublicBootstrap(true);
    await loadAuthenticatedWorkspace(false);
    showToast('Workspace refreshed.', 'success');
  });

  // Multi-Domain Request Buttons
  el('btnRequestDomainsTop').addEventListener('click', () => openRequestDomainModal(''));
  el('btnWorkspaceRequestDomains').addEventListener('click', () => openRequestDomainModal(''));
  el('btnSideRequestDomains').addEventListener('click', () => openRequestDomainModal(''));

  // Public Filters
  el('filterNewsDomain').addEventListener('change', renderGroupNewsView);
  el('searchResearchersInput').addEventListener('input', renderResearchersView);
  el('filterResearchersDomain').addEventListener('change', renderResearchersView);
  el('filterMyProjectsStage').addEventListener('change', renderMyProjectsList);

  // Public / Admin Post & Domain actions
  el('btnNewGlobalAnnouncement').addEventListener('click', () => openPostModal({ Scope: 'Global' }));
  el('btnPostGroupNews').addEventListener('click', () => openPostModal({ Scope: 'Group' }));
  el('btnAdminCreateDomain').addEventListener('click', () => openDomainModal(null));

  // Project Detail Navigation, Tabs, Leave, Delete & TRGARS Grant Export
  el('btnBackToWorkspace').addEventListener('click', () => switchView(STATE.user ? 'workspace' : 'domains'));
  document.querySelectorAll('#projectInnerTabs .inner-tab').forEach(tab => {
    tab.addEventListener('click', () => switchProjectInnerTab(tab.getAttribute('data-ptab')));
  });
  el('btnExportGrantPackage').addEventListener('click', () => openGrantExportModal(''));
  el('btnExportGrantFromPropTab').addEventListener('click', () => openGrantExportModal(''));
  el('btnAcknowledgeEthics').addEventListener('click', acknowledgeProjectEthicsAction);
  el('btnLeaveProject').addEventListener('click', leaveCurrentProjectAction);
  el('btnDeleteProjectInView').addEventListener('click', () => {
    if (STATE.activeProjectDetail) {
      confirmDeleteProjectAction(STATE.activeProjectDetail.project.ProjectID, STATE.activeProjectDetail.project.ProjectCode, true);
    }
  });

  // Open Review Board refresh
  el('btnRefreshReviewBoard').addEventListener('click', () => loadOpenReviewBoard(true));

  // Domain Console controls
  el('selectManagedDomain').addEventListener('change', (e) => loadManagedDomainDetail(e.target.value));
  el('btnEditManagedDomain').addEventListener('click', () => {
    if (STATE.activeManagedDomainDetail) openDomainModal(STATE.activeManagedDomainDetail.group);
  });
  el('btnCreateDomainProject').addEventListener('click', () => {
    if (STATE.activeManagedDomainDetail) openProjectModal(null, STATE.activeManagedDomainDetail.group.GroupID);
  });
  el('btnInviteDomainMember').addEventListener('click', () => {
    if (STATE.activeManagedDomainDetail) openInviteDomainMemberModal(STATE.activeManagedDomainDetail.group);
  });
  el('btnBulkInviteDomain').addEventListener('click', () => {
    if (STATE.activeManagedDomainDetail) openBulkInviteDomainModal(STATE.activeManagedDomainDetail.group);
  });
  el('btnDomainQuickPostNews').addEventListener('click', () => {
    const gid = el('selectManagedDomain').value;
    openPostModal({ Scope: 'Group', GroupID: gid });
  });

  // Global Admin Console tabs & actions
  document.querySelectorAll('#adminInnerTabs .inner-tab').forEach(tab => {
    tab.addEventListener('click', () => switchAdminInnerTab(tab.getAttribute('data-atab')));
  });
  el('btnAdminNewDomainTop').addEventListener('click', () => openDomainModal(null));
  el('btnAdminNewDomainTab').addEventListener('click', () => openDomainModal(null));
  el('btnAdminPreAddUser').addEventListener('click', () => openAdminUserModal(null));
  el('btnAdminNewGlobalPost').addEventListener('click', () => openPostModal({ Scope: 'Global' }));
  el('btnAdminExportBackup').addEventListener('click', downloadFullJsonBackupAction);
  el('btnRefreshAuditLog').addEventListener('click', loadAdminAuditLogs);
  el('adminUserSearchInput').addEventListener('input', renderAdminUsersTable);

  // Modal Close
  el('btnCloseModal').addEventListener('click', closeModal);
  el('modalBackdrop').addEventListener('click', (e) => {
    if (e.target === el('modalBackdrop')) closeModal();
  });
}

function switchView(viewName) {
  STATE.currentView = viewName;
  if (viewName !== 'projectDetail') {
    window.history.replaceState(null, '', '#' + viewName);
  }

  document.querySelectorAll('.portal-view').forEach(sec => sec.classList.add('hidden'));
  const targetSec = el('view-' + viewName);
  if (targetSec) targetSec.classList.remove('hidden');

  document.querySelectorAll('.nav-tab').forEach(tab => {
    tab.classList.toggle('active', tab.getAttribute('data-view') === viewName);
  });

  if (viewName === 'reviews' && STATE.user) {
    loadOpenReviewBoard(false);
  } else if (viewName === 'domainAdmin' && STATE.user) {
    initDomainAdminConsole();
  } else if (viewName === 'globalAdmin' && STATE.permissions.isGlobalAdmin) {
    initGlobalAdminConsole();
  }
}

function switchProjectInnerTab(tabKey) {
  STATE.currentProjectTab = tabKey;
  document.querySelectorAll('#projectInnerTabs .inner-tab').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-ptab') === tabKey);
  });
  document.querySelectorAll('.ptab-pane').forEach(pane => pane.classList.add('hidden'));
  const activePane = el('ptab-' + tabKey);
  if (activePane) activePane.classList.remove('hidden');
}

function switchAdminInnerTab(tabKey) {
  STATE.currentAdminTab = tabKey;
  document.querySelectorAll('#adminInnerTabs .inner-tab').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-atab') === tabKey);
  });
  document.querySelectorAll('.atab-pane').forEach(pane => pane.classList.add('hidden'));
  const activePane = el('atab-' + tabKey);
  if (activePane) activePane.classList.remove('hidden');
  if (tabKey === 'audit' && STATE.permissions.isGlobalAdmin) {
    loadAdminAuditLogs();
  }
}

/* ==========================================================================
 * API TRANSPORT (CORS-SAFE FOR GOOGLE APPS SCRIPT + GITHUB PAGES)
 * ========================================================================== */
async function apiCall(action, payload = {}) {
  if (!STATE.apiUrl) {
    throw new Error('Backend API URL is not configured yet.');
  }

  const bodyObj = Object.assign({}, payload, { action });
  if (STATE.sessionToken && !bodyObj.sessionToken) {
    bodyObj.sessionToken = STATE.sessionToken;
  }

  const response = await fetch(STATE.apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(bodyObj)
  });

  const data = await response.json();
  if (!data.ok) {
    if (data.code === 'AUTH_REQUIRED') {
      clearLocalSession();
      updateAuthHeaderUI();
    }
    throw new Error(data.error || 'Request failed.');
  }
  return data;
}

/* ==========================================================================
 * PUBLIC BOOTSTRAP & FRONT-PAGE VIEWS (VIEWS 1–4)
 * ========================================================================== */
async function loadPublicBootstrap(forceRefresh = false) {
  const res = await apiCall('getPublicBootstrap', { refresh: forceRefresh });
  STATE.publicOverview = res.overview;
  STATE.publicResearchers = res.researchers || [];
  if (res.taxonomy) {
    if (res.taxonomy.creditRoles) STATE.creditRoles = res.taxonomy.creditRoles;
    if (res.taxonomy.projectStages) STATE.projectStages = res.taxonomy.projectStages;
  }
  renderAllPublicViews();
}

function renderFallbackEmptyPublic() {
  STATE.publicOverview = {
    portalTitle: 'TERECONET Research Collaboration Portal',
    portalSubtitle: 'Multi-Domain Research Project & Open Peer-Review Workspace',
    fundingPortalUrl: 'https://funding.tereconet.com',
    contactEmail: 'tereconet.management@gmail.com',
    announcements: [],
    domains: [],
    groupNews: []
  };
  STATE.publicResearchers = [];
  renderAllPublicViews();
}

function renderAllPublicViews() {
  const ov = STATE.publicOverview;
  if (!ov) return;

  el('headerPortalTitle').textContent = ov.portalTitle || 'Research Collaboration Portal';
  el('headerPortalSubtitle').textContent = ov.portalSubtitle || 'Multi-Domain Research Project & Open Peer-Review Workspace';
  el('overviewHeroTitle').textContent = ov.portalTitle || 'TERECONET Research Collaboration Portal';
  el('footerContactEmail').textContent = ov.contactEmail || 'tereconet.management@gmail.com';
  if (ov.fundingPortalUrl && el('footerFundingLink')) {
    el('footerFundingLink').href = ov.fundingPortalUrl;
  }

  const domains = ov.domains || [];
  const curNewsDom = el('filterNewsDomain').value;
  const curResDom = el('filterResearchersDomain').value;
  const domainOptsHtml = '<option value="">All Research Domains</option>' +
    domains.map(d => `<option value="${esc(d.groupId)}">${esc(d.groupName)}</option>`).join('');
  el('filterNewsDomain').innerHTML = domainOptsHtml;
  el('filterResearchersDomain').innerHTML = domainOptsHtml;
  if (curNewsDom) el('filterNewsDomain').value = curNewsDom;
  if (curResDom) el('filterResearchersDomain').value = curResDom;

  const curStage = el('filterMyProjectsStage').value;
  el('filterMyProjectsStage').innerHTML = '<option value="">All Lifecycle Stages</option>' +
    STATE.projectStages.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
  if (curStage) el('filterMyProjectsStage').value = curStage;

  const totalProjects = domains.reduce((acc, d) => acc + (d.projectCount || 0), 0);
  el('statDomainCount').textContent = String(domains.length);
  el('statProjectCount').textContent = String(totalProjects);
  el('statResearcherCount').textContent = String(STATE.publicResearchers.length);

  renderOverviewView();
  renderDomainsView();
  renderGroupNewsView();
  renderResearchersView();
}

function renderOverviewView() {
  const ov = STATE.publicOverview;
  const isAdmin = STATE.permissions.isGlobalAdmin;
  el('btnNewGlobalAnnouncement').classList.toggle('hidden', !isAdmin);

  const anns = ov.announcements || [];
  if (anns.length === 0) {
    el('overviewAnnouncementsList').innerHTML = `<div class="empty-state">No global announcements published yet.</div>`;
  } else {
    el('overviewAnnouncementsList').innerHTML = anns.map(a => `
      <article class="subcard ${a.isPinned ? 'subcard-pinned' : ''}">
        <div class="subcard-top">
          <div>
            <div class="badge-row">
              <span class="mono-tag">${esc(a.categoryTag || 'Announcement')}</span>
              ${a.isPinned ? '<span class="status-pill status-pill-blue">Pinned</span>' : ''}
            </div>
            <h3 class="subcard-title">${esc(a.title)}</h3>
          </div>
          ${isAdmin ? `
            <div class="toolbar-controls">
              <button type="button" class="btn btn-outline btn-xs" onclick="editPostById('${escJs(a.postId)}', 'Global')">Edit</button>
              <button type="button" class="btn btn-danger btn-xs" onclick="confirmDeletePost('${escJs(a.postId)}')">Delete</button>
            </div>
          ` : ''}
        </div>
        <div class="text-sm pre-line">${esc(a.content)}</div>
        <div class="subcard-meta">
          <span>Published: <strong>${esc(a.publishedAt)}</strong></span>
          <span>•</span>
          <span>By ${esc(a.authorName)}</span>
          ${a.externalUrl ? `<span>•</span><a href="${esc(a.externalUrl)}" target="_blank" rel="noopener">Related Link ↗</a>` : ''}
        </div>
      </article>
    `).join('');
  }

  const domains = ov.domains || [];
  if (domains.length === 0) {
    el('overviewDomainsList').innerHTML = `<div class="empty-state">No active research domains yet.</div>`;
  } else {
    el('overviewDomainsList').innerHTML = domains.map(d => {
      const leadersStr = (d.leaders || []).map(l => l.displayName).join(', ') || 'TBA';
      const mySt = STATE.myGroupStatusMap && STATE.myGroupStatusMap[d.groupId];
      let actionHtml = '';
      if (STATE.user) {
        if (mySt && mySt.status === 'Active') {
          actionHtml = `<span class="status-pill status-pill-green">✓ Active (${esc(mySt.groupRole)})</span>`;
        } else if (mySt && mySt.status === 'PendingApproval') {
          actionHtml = `<span class="status-pill status-pill-amber">Pending Leader Approval</span>`;
        } else if (mySt && mySt.status === 'PendingConsent') {
          actionHtml = `<span class="status-pill status-pill-blue">Invited — Click Agree Above</span>`;
        } else {
          actionHtml = `<button type="button" class="btn btn-outline btn-xs" onclick="openRequestDomainModal('${escJs(d.groupId)}')">+ Request Membership</button>`;
        }
      }
      return `
        <div class="subcard">
          <div class="badge-row">
            <span class="mono-badge">${esc(d.groupCode || 'DOMAIN')}</span>
            <span class="status-pill status-pill-green"><span class="status-dot"></span> ${d.projectCount} Projects • ${d.memberCount} Members</span>
          </div>
          <h3 class="subcard-title">${esc(d.groupName)}</h3>
          <p class="text-muted text-sm">${esc(d.description)}</p>
          <div class="subcard-meta" style="justify-content:space-between;">
            <span><strong>Group Lead:</strong> ${esc(leadersStr)}</span>
            ${actionHtml}
          </div>
        </div>
      `;
    }).join('');
  }

  const recentNews = (ov.groupNews || []).slice(0, 4);
  if (recentNews.length === 0) {
    el('overviewRecentNewsList').innerHTML = `<div class="text-muted text-sm">No group updates posted yet.</div>`;
  } else {
    el('overviewRecentNewsList').innerHTML = recentNews.map(n => `
      <div class="compact-news-item">
        <div class="text-xs text-muted">${esc(n.groupCode || 'GROUP')} • ${esc(n.publishedAt)}</div>
        <div style="font-weight:700;color:#0B2545;font-size:13.8px;margin-top:2px;">${esc(n.title)}</div>
      </div>
    `).join('');
  }
}

function renderDomainsView() {
  const domains = (STATE.publicOverview && STATE.publicOverview.domains) || [];
  el('btnAdminCreateDomain').classList.toggle('hidden', !STATE.permissions.isGlobalAdmin);
  el('btnRequestDomainsTop').classList.toggle('hidden', !STATE.user);

  if (domains.length === 0) {
    el('domainsFullContainer').innerHTML = `<div class="empty-state">No active research domains configured yet.</div>`;
    return;
  }

  el('domainsFullContainer').innerHTML = domains.map(d => {
    const leadersStr = (d.leaders || []).map(l => `${l.displayName}${l.affiliation ? ' (' + l.affiliation + ')' : ''}`).join(', ') || 'Pending Appointment';
    const canEditDomain = STATE.permissions.isGlobalAdmin || (STATE.permissions.ledGroupIds || []).includes(d.groupId);
    const mySt = STATE.myGroupStatusMap && STATE.myGroupStatusMap[d.groupId];

    let memberControlHtml = '';
    if (!STATE.user) {
      memberControlHtml = `<button type="button" class="btn btn-outline btn-sm" onclick="openSignInModal()">Sign in to Request Membership</button>`;
    } else if (mySt && mySt.status === 'Active') {
      memberControlHtml = `<span class="status-pill status-pill-green">✓ Active ${esc(mySt.groupRole)}</span>`;
    } else if (mySt && mySt.status === 'PendingApproval') {
      memberControlHtml = `
        <span class="status-pill status-pill-amber">Pending Approval</span>
        <button type="button" class="btn btn-ghost btn-xs" onclick="withdrawDomainRequestAction('${escJs(mySt.groupMemberId)}')">Withdraw</button>
      `;
    } else if (mySt && mySt.status === 'PendingConsent') {
      memberControlHtml = `<span class="status-pill status-pill-blue">Invitation Waiting</span>`;
    } else {
      memberControlHtml = `<button type="button" class="btn btn-navy btn-sm" onclick="openRequestDomainModal('${escJs(d.groupId)}')">+ Request Domain Membership</button>`;
    }

    const projectsHtml = (d.projects || []).length === 0
      ? `<div class="empty-state mt-12">Subgroup topics are currently being registered for this domain.</div>`
      : `<div class="table-responsive mt-12">
          <table class="data-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Topic / Subgroup Project</th>
                <th>Project Leader(s)</th>
                <th>Lifecycle Stage</th>
                <th>Access (Invitation-Only)</th>
              </tr>
            </thead>
            <tbody>
              ${d.projects.map(p => {
                const canEnter = canUserEnterProject(p.projectId, d.groupId);
                return `
                  <tr>
                    <td><span class="mono-badge">${esc(p.projectCode)}</span></td>
                    <td>
                      <div style="font-weight:700;color:#0B2545;">${esc(p.title)}</div>
                      ${p.summary ? `<div class="text-muted text-xs">${esc(p.summary)}</div>` : ''}
                    </td>
                    <td>${esc((p.leaders || []).join(', ') || '—')}</td>
                    <td>${renderStagePill(p.stage)}</td>
                    <td>
                      ${p.finalDOI ? `<a href="${esc(formatDoiUrl(p.finalDOI))}" target="_blank" rel="noopener" class="mono-tag">DOI ↗</a> ` : ''}
                      ${canEnter
                        ? `<button type="button" class="btn btn-outline btn-xs" onclick="openProjectWorkspace('${escJs(p.projectId)}')">Open Workspace →</button>`
                        : '<span class="text-xs text-muted">Subgroup Invite Only</span>'}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>`;

    return `
      <div class="card card-shaded-top">
        <div class="card-header-row">
          <div>
            <div class="badge-row">
              <span class="mono-badge">${esc(d.groupCode)}</span>
              <span class="status-pill status-pill-green"><span class="status-dot"></span> ${d.memberCount} Active Researchers • ${d.projectCount} Projects</span>
            </div>
            <h2 class="section-title">${esc(d.groupName)}</h2>
            <p class="text-muted text-sm">${esc(d.description)}</p>
            <div class="text-sm mt-8"><strong>Domain Leadership:</strong> ${esc(leadersStr)}</div>
          </div>
          <div class="toolbar-controls">
            ${memberControlHtml}
            ${canEditDomain ? `<button type="button" class="btn btn-outline btn-sm" onclick="jumpToDomainConsole('${escJs(d.groupId)}')">Manage Domain</button>` : ''}
          </div>
        </div>
        ${projectsHtml}
      </div>
    `;
  }).join('');
}

function renderGroupNewsView() {
  const allNews = (STATE.publicOverview && STATE.publicOverview.groupNews) || [];
  const filterGid = el('filterNewsDomain').value;
  const canPost = STATE.permissions.isGlobalAdmin || STATE.permissions.isGroupLeader;
  el('btnPostGroupNews').classList.toggle('hidden', !canPost);

  const filtered = filterGid ? allNews.filter(n => n.groupId === filterGid) : allNews;
  if (filtered.length === 0) {
    el('groupNewsFullList').innerHTML = `<div class="empty-state">No group news items match the selected filter.</div>`;
    return;
  }

  el('groupNewsFullList').innerHTML = filtered.map(n => {
    const canEdit = STATE.permissions.isGlobalAdmin || (STATE.permissions.ledGroupIds || []).includes(n.groupId);
    return `
      <article class="card ${n.isPinned ? 'subcard-pinned' : ''}">
        <div class="subcard-top">
          <div>
            <div class="badge-row">
              <span class="mono-badge">${esc(n.groupCode || n.groupName || 'Domain')}</span>
              <span class="mono-tag">${esc(n.categoryTag || 'Group News')}</span>
              ${n.isPinned ? '<span class="status-pill status-pill-blue">Pinned</span>' : ''}
            </div>
            <h3 class="section-title mt-8">${esc(n.title)}</h3>
          </div>
          ${canEdit ? `
            <div class="toolbar-controls">
              <button type="button" class="btn btn-outline btn-xs" onclick="editPostById('${escJs(n.postId)}', 'Group')">Edit</button>
              <button type="button" class="btn btn-danger btn-xs" onclick="confirmDeletePost('${escJs(n.postId)}')">Delete</button>
            </div>
          ` : ''}
        </div>
        <div class="pre-line mt-8">${esc(n.content)}</div>
        <div class="subcard-meta">
          <span><strong>${esc(n.groupName)}</strong></span>
          <span>•</span>
          <span>Published: ${esc(n.publishedAt)} by ${esc(n.authorName)}</span>
          ${n.externalUrl ? `<span>•</span><a href="${esc(n.externalUrl)}" target="_blank" rel="noopener">External Link / DOI ↗</a>` : ''}
        </div>
      </article>
    `;
  }).join('');
}

function renderResearchersView() {
  const query = el('searchResearchersInput').value.trim().toLowerCase();
  const domainFilter = el('filterResearchersDomain').value;

  const list = (STATE.publicResearchers || []).filter(r => {
    if (domainFilter && !(r.domains || []).some(d => d.groupId === domainFilter)) {
      return false;
    }
    if (!query) return true;
    const hay = [
      r.displayName,
      r.affiliation,
      r.shortBio,
      r.researchInterests,
      ...(r.domains || []).map(d => d.groupName)
    ].join(' ').toLowerCase();
    return hay.includes(query);
  });

  if (list.length === 0) {
    el('researchersGrid').innerHTML = `<div class="empty-state" style="grid-column:1/-1;">No researcher profiles match your search criteria.</div>`;
    return;
  }

  el('researchersGrid').innerHTML = list.map(r => {
    const initials = getInitials(r.displayName);
    const isMe = STATE.user && STATE.user.userId === r.userId;
    const interests = (r.researchInterests || '').split(/[;,]/).map(s => s.trim()).filter(Boolean);

    return `
      <div class="researcher-card">
        <div>
          <div class="researcher-header">
            <div class="avatar-circle">${esc(initials)}</div>
            <div style="flex:1;">
              <div style="display:flex;justify-content:space-between;align-items:start;gap:8px;">
                <h3 class="researcher-name">${esc(r.displayName)}</h3>
                ${isMe ? `<button type="button" class="btn btn-outline btn-xs" onclick="openProfileModal(false)">Edit Mine</button>` : ''}
              </div>
              <div class="researcher-affil">${esc(r.affiliation || 'TERECONET Researcher')}</div>
            </div>
          </div>

          ${r.shortBio ? `<p class="text-sm mt-12" style="color:#334155;">${esc(r.shortBio)}</p>` : ''}

          ${interests.length ? `
            <div class="mt-8">
              ${interests.map(kw => `<span class="credit-chip">${esc(kw)}</span>`).join('')}
            </div>
          ` : ''}

          ${(r.domains || []).length ? `
            <div class="mt-12 text-xs">
              <strong>Domains:</strong>
              ${r.domains.map(d => `<span class="credit-chip credit-chip-blue">${esc(d.groupName)}${d.groupRole === 'GroupLeader' ? ' (Group Leader)' : ''}</span>`).join('')}
            </div>
          ` : ''}

          ${(r.projects || []).length ? `
            <div class="mt-8 text-xs text-muted">
              <strong>Projects:</strong> ${r.projects.map(p => `${esc(p.projectCode)}${p.creditRoles && p.creditRoles.length ? ' [' + esc(p.creditRoles.slice(0, 2).join(', ')) + (p.creditRoles.length > 2 ? '…' : '') + ']' : ''}`).join(' • ')}
            </div>
          ` : ''}
        </div>

        <div class="subcard-meta" style="border-top:1px solid #E2E8F0;padding-top:10px;">
          ${r.orcid ? `<a href="${esc(formatOrcidUrl(r.orcid))}" target="_blank" rel="noopener">ORCID ↗</a>` : ''}
          ${r.profileUrl ? `<a href="${esc(r.profileUrl)}" target="_blank" rel="noopener">Scholar / Profile ↗</a>` : ''}
          ${r.publicContactEmail ? `<a href="mailto:${esc(r.publicContactEmail)}">${esc(r.publicContactEmail)}</a>` : ''}
          ${(!r.orcid && !r.profileUrl && !r.publicContactEmail) ? `<span>TERECONET Verified Member</span>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

/* ==========================================================================
 * GOOGLE SIGN-IN, PROFILE CUSTOMIZATION, DOMAIN REQUESTS & INVITE BANNERS
 * ========================================================================== */
function openSignInModal() {
  const localClientId = localStorage.getItem(STORAGE_KEYS.CLIENT_ID) || '';
  const sheetClientId = (STATE.publicOverview && STATE.publicOverview.googleClientId) || '';
  const rawId = localClientId || DEFAULT_GOOGLE_CLIENT_ID || sheetClientId;
  const clientId = String(rawId).replace(/["'\s]/g, '');
  const isFileProtocol = window.location.protocol === 'file:';
  const currentOrigin = window.location.origin;

  openModal('Sign in to TERECONET Research Collaboration Portal', `
    <div style="text-align:center;padding:10px 6px;">
      <p class="text-sm" style="color:#334155;margin-top:0;">
        Sign in with your Google account to customize your Researcher Profile, request Research Domain membership, accept invitation-only subgroup invitations, and participate in collegial open peer review.
      </p>
      ${isFileProtocol ? `
        <div class="alert-banner alert-amber" style="text-align:left;">
          <strong>Local File Detected (<code>file://</code>):</strong> Google OAuth blocks sign-in when <code>index.html</code> is opened directly from disk (<code>no registered origin</code>). Host on GitHub Pages or run a local server (e.g., <code>http://localhost:5500</code>) and add that origin to your Google OAuth Client ID.
        </div>
      ` : !clientId ? `
        <div class="alert-banner alert-amber" style="text-align:left;">
          <strong>Google Client ID Not Set Yet:</strong> Paste your Google OAuth 2.0 Web Client ID (ending in <code>.apps.googleusercontent.com</code>) into the <code>GOOGLE_CLIENT_ID</code> row of the <code>Settings</code> sheet, or paste it below to test immediately:
          <div style="display:flex;gap:8px;margin-top:10px;">
            <input type="text" id="inpRuntimeClientId" class="form-input form-input-sm" style="flex:1;" placeholder="1234567890-abc...apps.googleusercontent.com" />
            <button type="button" class="btn btn-navy btn-sm" onclick="saveRuntimeGoogleClientId()">Apply</button>
          </div>
        </div>
      ` : `
        <div id="googleBtnRenderTarget" style="display:flex;justify-content:center;margin:22px 0;min-height:44px;"></div>
        <details style="text-align:left;margin-top:14px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:10px 14px;">
          <summary class="text-xs" style="cursor:pointer;font-weight:700;color:#475569;">
            Troubleshooting "Access blocked: Authorization Error (no registered origin / invalid_client)"
          </summary>
          <div class="text-xs text-muted mt-8" style="line-height:1.6;">
            <div>1. In <strong>Google Cloud Console &rarr; APIs &amp; Services &rarr; Credentials</strong>, open your OAuth 2.0 Web Client ID (ending in <code>…${esc(clientId.slice(-30))}</code>).</div>
            <div>2. Under <strong>Authorized JavaScript origins</strong>, add this exact origin (no trailing slash): <code>${esc(currentOrigin)}</code></div>
            <div>3. Wait 2–5 minutes after saving in Google Cloud, or test another Client ID right here:</div>
            <div style="display:flex;gap:6px;margin-top:8px;">
              <input type="text" id="inpRuntimeClientId" class="form-input form-input-sm" style="flex:1;" value="${esc(clientId)}" placeholder="...apps.googleusercontent.com" />
              <button type="button" class="btn btn-outline btn-xs" onclick="saveRuntimeGoogleClientId()">Use ID</button>
              <button type="button" class="btn btn-ghost btn-xs" onclick="loadPublicBootstrap(true).then(openSignInModal)">Reload Sheet</button>
            </div>
          </div>
        </details>
      `}
      <p class="text-xs text-muted mt-12">
        Your login email is never exposed publicly on the Researcher Directory unless you explicitly enter a Public Contact Email in your profile settings.
      </p>
    </div>
  `);

  if (!isFileProtocol && clientId) {
    const renderGsi = () => {
      if (window.google && window.google.accounts && window.google.accounts.id && el('googleBtnRenderTarget')) {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: handleGoogleCredentialResponse
        });
        window.google.accounts.id.renderButton(
          el('googleBtnRenderTarget'),
          { theme: 'outline', size: 'large', shape: 'rectangular', text: 'signin_with', width: 300 }
        );
      }
    };
    if (window.google && window.google.accounts && window.google.accounts.id) {
      renderGsi();
    } else {
      setTimeout(renderGsi, 600);
    }
  }
}

function saveRuntimeGoogleClientId() {
  const inp = el('inpRuntimeClientId');
  const val = String(inp ? inp.value : '').replace(/["'\s]/g, '');
  if (!val) {
    localStorage.removeItem(STORAGE_KEYS.CLIENT_ID);
    localStorage.removeItem(STORAGE_KEYS.LEGACY_CLIENT_ID);
  } else {
    localStorage.setItem(STORAGE_KEYS.CLIENT_ID, val);
  }
  openSignInModal();
}

async function handleGoogleCredentialResponse(response) {
  try {
    showToast('Verifying Google account…');
    const res = await apiCall('googleLogin', { idToken: response.credential });
    STATE.sessionToken = res.sessionToken;
    localStorage.setItem(STORAGE_KEYS.SESSION_TOKEN, res.sessionToken);
    localStorage.setItem(STORAGE_KEYS.LEGACY_SESSION_TOKEN, res.sessionToken);
    STATE.user = res.user;

    closeModal();
    await loadAuthenticatedWorkspace(false);
    await loadPublicBootstrap(true);

    showToast('Signed in as ' + STATE.user.displayName, 'success');
    if (res.needsProfileConfirmation) {
      openProfileModal(true);
    } else {
      switchView('workspace');
    }
  } catch (err) {
    showToast(err.message || 'Google Sign-In failed.', 'error');
  }
}

async function handleSignOut() {
  try {
    if (STATE.sessionToken) {
      await apiCall('logout', {});
    }
  } catch (e) {}
  clearLocalSession();
  updateAuthHeaderUI();
  renderAllPublicViews();
  switchView('overview');
  showToast('Signed out.');
}

function clearLocalSession() {
  localStorage.removeItem(STORAGE_KEYS.SESSION_TOKEN);
  localStorage.removeItem(STORAGE_KEYS.LEGACY_SESSION_TOKEN);
  STATE.sessionToken = '';
  STATE.user = null;
  STATE.permissions = { isGlobalAdmin: false, isGroupLeader: false, ledGroupIds: [], pendingApprovalCount: 0 };
  STATE.pendingGroupInvites = [];
  STATE.pendingProjectInvites = [];
  STATE.myDomainRequests = [];
  STATE.myGroupStatusMap = {};
  STATE.myGroups = [];
  STATE.manageableGroups = [];
  STATE.myProjects = [];
  STATE.myReviewAssignments = [];
}

function updateAuthHeaderUI() {
  const signedIn = Boolean(STATE.user);
  const totalInvites = (STATE.pendingGroupInvites || []).length + (STATE.pendingProjectInvites || []).length;

  el('authSignedOutBox').classList.toggle('hidden', signedIn);
  el('authSignedInBox').classList.toggle('hidden', !signedIn);
  el('authNavTabs').classList.toggle('hidden', !signedIn);
  el('globalInviteBanner').classList.toggle('hidden', !signedIn || totalInvites === 0);

  if (!signedIn) return;

  el('headerUserName').textContent = STATE.user.displayName || 'My Profile';
  let roleLabel = 'Member';
  if (STATE.permissions.isGlobalAdmin) roleLabel = 'Global Admin';
  else if (STATE.permissions.isGroupLeader) roleLabel = 'Group Leader';
  el('headerUserRoleBadge').textContent = roleLabel;

  const canDomainAdmin = STATE.permissions.isGlobalAdmin || STATE.permissions.isGroupLeader;
  el('tabDomainAdmin').classList.toggle('hidden', !canDomainAdmin);
  el('tabGlobalAdmin').classList.toggle('hidden', !STATE.permissions.isGlobalAdmin);

  // My Workspace pending invites badge (Domain + Subgroup invites)
  const badgeInv = el('badgePendingInvites');
  badgeInv.textContent = String(totalInvites);
  badgeInv.classList.toggle('hidden', totalInvites === 0);

  // Domain Console pending membership requests badge
  const reqCount = Number(STATE.permissions.pendingApprovalCount || 0);
  const badgeReq = el('badgeDomainRequests');
  badgeReq.textContent = String(reqCount);
  badgeReq.classList.toggle('hidden', !canDomainAdmin || reqCount === 0);

  if (STATE.mailQuotaRemaining !== null && STATE.mailQuotaRemaining !== undefined) {
    const qText = `Gmail Quota: ${STATE.mailQuotaRemaining}/day`;
    el('domainMailQuotaBadge').textContent = qText;
    el('adminMailQuotaBadge').textContent = qText;
  }
}

function openProfileModal(isFirstLogin = false) {
  if (!STATE.user) return;
  const u = STATE.user;

  openModal(isFirstLogin ? 'Welcome! Customize Your Researcher Profile' : 'Edit My Researcher Profile', `
    <form id="formMyProfile" class="form-grid">
      ${isFirstLogin ? `
        <div class="callout-note">
          Please confirm or modify how your name and academic details should appear across projects, open peer reviews, and the front-page <strong>Researcher Profiles</strong> tab. You can update these details at any time, and request membership in Research Domains right after saving.
        </div>
      ` : ''}
      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Display Name (with Title if preferred) *</label>
          <input type="text" name="displayName" class="form-input" required value="${esc(u.displayName || '')}" placeholder="e.g., TS. Nguyễn Văn A / Dr. Nguyen Van A" />
        </div>
        <div class="form-group">
          <label class="form-label">Institutional Affiliation</label>
          <input type="text" name="affiliation" class="form-input" value="${esc(u.affiliation || '')}" placeholder="e.g., Industrial University of Ho Chi Minh City" />
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">Research Interests / Keywords (semicolon-separated)</label>
        <input type="text" name="researchInterests" class="form-input" value="${esc(u.researchInterests || '')}" placeholder="e.g., Teacher Identity; Reflective Practice; AI in ELT" />
      </div>

      <div class="form-group">
        <label class="form-label">Short Academic Bio (1–3 sentences)</label>
        <textarea name="shortBio" class="form-textarea">${esc(u.shortBio || '')}</textarea>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">ORCID iD (optional)</label>
          <input type="text" name="orcid" class="form-input" value="${esc(u.orcid || '')}" placeholder="0000-0002-1825-0097" />
        </div>
        <div class="form-group">
          <label class="form-label">Google Scholar / Institutional Profile URL</label>
          <input type="url" name="profileUrl" class="form-input" value="${esc(u.profileUrl || '')}" placeholder="https://scholar.google.com/..." />
        </div>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Optional Public Contact Email</label>
          <input type="email" name="publicContactEmail" class="form-input" value="${esc(u.publicContactEmail || '')}" placeholder="Leave blank to keep email private" />
          <span class="form-hint">Your Google Sign-In email (${esc(u.googleEmail)}) is never shown publicly unless entered here.</span>
        </div>
        <div class="form-group" style="justify-content:center;">
          <label class="credit-check-item" style="margin-top:18px;font-weight:600;">
            <input type="checkbox" name="isPublicProfile" ${u.isPublicProfile !== false ? 'checked' : ''} />
            <span>Show my card in the public Researcher Profiles tab (once active in a Research Domain)</span>
          </label>
        </div>
      </div>

      <div class="modal-footer-btns">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-navy">Save Researcher Profile</button>
      </div>
    </form>
  `);

  el('formMyProfile').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await apiCall('updateMyProfile', {
        displayName: fd.get('displayName'),
        affiliation: fd.get('affiliation'),
        researchInterests: fd.get('researchInterests'),
        shortBio: fd.get('shortBio'),
        orcid: fd.get('orcid'),
        profileUrl: fd.get('profileUrl'),
        publicContactEmail: fd.get('publicContactEmail'),
        isPublicProfile: fd.get('isPublicProfile') === 'on'
      });
      STATE.user = res.user;
      closeModal();
      updateAuthHeaderUI();
      renderWorkspaceView();
      await loadPublicBootstrap(true);
      showToast('Researcher Profile updated!', 'success');
      if (isFirstLogin) switchView('workspace');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

/**
 * Multi-Domain Membership Request Modal (Member Side)
 * Approved strictly by the Domain's Group Leader or Global Admin.
 */
function openRequestDomainModal(preselectGroupId = '') {
  if (!STATE.user) {
    openSignInModal();
    return;
  }

  const allDomains = (STATE.publicOverview && STATE.publicOverview.domains) || [];
  const statusMap = STATE.myGroupStatusMap || {};
  const eligible = allDomains.filter(d => {
    const st = statusMap[d.groupId] && statusMap[d.groupId].status;
    return st !== 'Active' && st !== 'PendingApproval';
  });

  if (eligible.length === 0) {
    showToast('You are already an active member (or have a pending request) across all active Research Domains.', 'info');
    return;
  }

  openModal('Request Research Domain Membership', `
    <form id="formRequestDomains" class="form-grid">
      <div class="callout-note">
        Select one or more TERECONET Research Domains you wish to join. Requests are reviewed and approved by the respective <strong>Domain / Group Leader</strong> (or Global Admin). Note that individual topic subgroups remain strictly invitation-only.
      </div>

      <div class="form-group">
        <label class="form-label">Select Research Domain(s) *</label>
        <div class="stack-list-sm">
          ${eligible.map(d => `
            <label class="subcard credit-check-item" style="padding:12px 14px;margin:0;">
              <input type="checkbox" name="reqGroupIds" value="${esc(d.groupId)}" ${(preselectGroupId === d.groupId || eligible.length === 1) ? 'checked' : ''} />
              <div>
                <div style="font-weight:700;color:#0B2545;">${esc(d.groupCode)} — ${esc(d.groupName)}</div>
                <div class="text-xs text-muted">${esc(d.description || '')}</div>
              </div>
            </label>
          `).join('')}
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">Brief Research Alignment / Motivation Note (for Group Leader)</label>
        <textarea name="requestNote" class="form-textarea" placeholder="Briefly share your background, research interests, or how you hope to contribute to this domain…"></textarea>
      </div>

      <div class="modal-footer-btns">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-navy">Submit Membership Request</button>
      </div>
    </form>
  `);

  el('formRequestDomains').addEventListener('submit', async (e) => {
    e.preventDefault();
    const chosenIds = getCheckedValues(e.target, 'reqGroupIds');
    if (chosenIds.length === 0) {
      showToast('Please tick at least one Research Domain.', 'error');
      return;
    }
    const fd = new FormData(e.target);
    try {
      const res = await apiCall('requestDomainMembership', {
        groupIds: chosenIds,
        requestNote: fd.get('requestNote')
      });
      closeModal();
      showToast(res.message, 'success');
      await loadAuthenticatedWorkspace(false);
      renderAllPublicViews();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

async function withdrawDomainRequestAction(groupMemberId) {
  if (!confirm('Withdraw this pending Domain membership request?')) return;
  try {
    const res = await apiCall('withdrawDomainRequest', { groupMemberId });
    showToast(res.message, 'success');
    await loadAuthenticatedWorkspace(false);
    renderAllPublicViews();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function leaveDomainAction(groupId, groupName) {
  if (!confirm(`Leave "${groupName}"?\n\nNote: Leaving a Research Domain will also move any active subgroup memberships in that domain to Alumni status.`)) return;
  try {
    const res = await apiCall('leaveGroup', { groupId });
    showToast(res.message, 'success');
    await loadAuthenticatedWorkspace(false);
    await loadPublicBootstrap(true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ==========================================================================
 * AUTHENTICATED WORKSPACE & CONSENT INVITATION BANNERS (VIEW 5)
 * ========================================================================== */
async function loadAuthenticatedWorkspace(silent = false) {
  try {
    const res = await apiCall('getMyWorkspace', {});
    STATE.user = res.user;
    STATE.permissions = res.permissions || { isGlobalAdmin: false, isGroupLeader: false, ledGroupIds: [], pendingApprovalCount: 0 };
    STATE.pendingGroupInvites = res.pendingGroupInvites || [];
    STATE.pendingProjectInvites = res.pendingProjectInvites || [];
    STATE.myDomainRequests = res.myDomainRequests || [];
    STATE.myGroupStatusMap = res.myGroupStatusMap || {};
    STATE.myGroups = res.myGroups || [];
    STATE.manageableGroups = res.manageableGroups || [];
    STATE.myProjects = res.projects || [];
    STATE.myReviewAssignments = res.myReviewAssignments || [];
    STATE.leaderUserDirectory = res.leaderUserDirectory || [];
    STATE.adminSettings = res.adminSettings || null;
    STATE.mailQuotaRemaining = res.mailQuotaRemaining;

    updateAuthHeaderUI();
    renderPendingInvitesBanner();
    renderWorkspaceView();
    renderAllPublicViews();
    loadOpenReviewBoard(false);
  } catch (err) {
    if (!silent) showToast(err.message, 'error');
  }
}

function renderPendingInvitesBanner() {
  const box = el('globalInviteBanner');
  const gInvites = STATE.pendingGroupInvites || [];
  const pInvites = STATE.pendingProjectInvites || [];
  if (!STATE.user || (gInvites.length === 0 && pInvites.length === 0)) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }

  box.classList.remove('hidden');

  const domainHtml = gInvites.map(inv => `
    <div class="invite-banner">
      <div>
        <div class="eyebrow">Pending Research Domain Invitation</div>
        <div style="font-size:16px;font-weight:700;color:#0B2545;">
          Invitation to join ${esc(inv.groupName)} (${esc(inv.proposedRole)})
        </div>
        <div class="text-sm text-muted">
          Invited by <strong>${esc(inv.invitedBy)}</strong> on ${esc(inv.invitedAt)}. Click <strong>Agree</strong> to confirm your allocation into this domain.
        </div>
      </div>
      <div class="toolbar-controls">
        <button type="button" class="btn btn-green" onclick="respondToGroupInvite('${escJs(inv.groupMemberId)}', true)">
          ✓ Agree to Join Domain
        </button>
        <button type="button" class="btn btn-outline" onclick="respondToGroupInvite('${escJs(inv.groupMemberId)}', false)">
          Decline
        </button>
      </div>
    </div>
  `).join('');

  const projectHtml = pInvites.map(pinv => `
    <div class="invite-banner invite-banner-subgroup">
      <div style="max-width:760px;">
        <div class="eyebrow">Confidential Subgroup Invitation (${esc(pinv.groupCode || pinv.groupName)})</div>
        <div style="font-size:16px;font-weight:700;color:#0B2545;">
          ${esc(pinv.projectCode)}: ${esc(pinv.title)} — Invited as ${esc(pinv.proposedLevel)}
        </div>
        ${(pinv.proposedCredits && pinv.proposedCredits.length) ? `
          <div class="mt-8">
            <span class="text-xs text-muted"><strong>Proposed CRediT Roles:</strong></span>
            ${pinv.proposedCredits.map(c => `<span class="credit-chip credit-chip-blue">${esc(c)}</span>`).join('')}
          </div>
        ` : ''}
        <div class="text-xs text-muted mt-8">
          Invited by <strong>${esc(pinv.invitedBy)}</strong> (${esc(pinv.invitedAt)}). Clicking <strong>Agree</strong> confirms your participation and acknowledges the subgroup's CRediT authorship &amp; BERA Ethical Guidelines agreement.
        </div>
      </div>
      <div class="toolbar-controls">
        <button type="button" class="btn btn-navy" onclick="respondToProjectInviteAction('${escJs(pinv.projMemberId)}', true)">
          ✓ Agree &amp; Acknowledge Ethics
        </button>
        <button type="button" class="btn btn-outline" onclick="respondToProjectInviteAction('${escJs(pinv.projMemberId)}', false)">
          Decline
        </button>
      </div>
    </div>
  `).join('');

  box.innerHTML = domainHtml + projectHtml;
}

async function respondToGroupInvite(groupMemberId, agree) {
  try {
    const res = await apiCall('respondGroupInvite', { groupMemberId, agree });
    showToast(res.message, 'success');
    await loadAuthenticatedWorkspace(false);
    await loadPublicBootstrap(true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function respondToProjectInviteAction(projMemberId, agree) {
  try {
    const res = await apiCall('respondProjectInvite', { projMemberId, agree });
    showToast(res.message, 'success');
    await loadAuthenticatedWorkspace(false);
    await loadPublicBootstrap(true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderWorkspaceView() {
  if (!STATE.user) return;
  const u = STATE.user;
  el('workspaceGreetingTitle').textContent = `Welcome, ${u.displayName}`;

  el('myProfileSnapshotBox').innerHTML = `
    <div style="font-weight:700;font-size:16px;color:#0B2545;">${esc(u.displayName)}</div>
    <div class="text-sm text-muted">${esc(u.affiliation || 'No affiliation set yet')}</div>
    ${u.researchInterests ? `<div class="mt-8">${u.researchInterests.split(/[;,]/).map(s => s.trim()).filter(Boolean).map(k => `<span class="credit-chip">${esc(k)}</span>`).join('')}</div>` : ''}
    <div class="kv-list mt-12" style="padding-top:10px;border-top:1px solid #E2E8F0;">
      <div class="kv-row">
        <span class="kv-label">Sign-In Email</span>
        <span class="kv-val text-xs">${esc(u.googleEmail)}</span>
      </div>
      <div class="kv-row">
        <span class="kv-label">Public Directory</span>
        <span class="kv-val">${u.isPublicProfile ? 'Visible' : 'Hidden'}</span>
      </div>
    </div>
  `;

  // Active Domains
  if (STATE.myGroups.length === 0) {
    el('myDomainsList').innerHTML = `<div class="text-sm text-muted">You are not yet an active member of a Research Domain. Click <strong>+ Request</strong> above to apply.</div>`;
  } else {
    el('myDomainsList').innerHTML = STATE.myGroups.map(g => `
      <div class="subcard" style="padding:10px 14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <span class="mono-badge">${esc(g.groupCode)}</span>
          <div class="toolbar-controls">
            <span class="role-chip">${esc(g.groupRole)}</span>
            <button type="button" class="btn btn-ghost btn-xs" title="Leave Domain" onclick="leaveDomainAction('${escJs(g.groupId)}', '${escJs(g.groupName)}')">Leave</button>
          </div>
        </div>
        <div style="font-weight:700;color:#0B2545;margin-top:6px;font-size:14px;">${esc(g.groupName)}</div>
      </div>
    `).join('');
  }

  // Outgoing Pending Domain Requests
  const reqBox = el('myPendingDomainRequestsBox');
  const reqs = STATE.myDomainRequests || [];
  if (reqs.length === 0) {
    reqBox.classList.add('hidden');
    reqBox.innerHTML = '';
  } else {
    reqBox.classList.remove('hidden');
    reqBox.innerHTML = `
      <div class="eyebrow" style="margin-top:6px;">My Pending Requests</div>
      <div class="stack-list-sm">
        ${reqs.map(rq => `
          <div class="subcard" style="padding:10px 12px;background:#FFFBEB;border-color:#FCD34D;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong style="font-size:13px;color:#92400E;">${esc(rq.groupCode)} — Pending Approval</strong>
              <button type="button" class="btn btn-ghost btn-xs" onclick="withdrawDomainRequestAction('${escJs(rq.groupMemberId)}')">Withdraw</button>
            </div>
            <div class="text-xs text-muted">Requested on ${esc(rq.requestedAt)}</div>
          </div>
        `).join('')}
      </div>
    `;
  }

  renderMyProjectsList();
  renderMyReviewsList();
}

function renderMyProjectsList() {
  const stageFilter = el('filterMyProjectsStage').value;
  const list = (STATE.myProjects || []).filter(p => !stageFilter || p.stage === stageFilter);

  if (list.length === 0) {
    el('myProjectsList').innerHTML = `<div class="empty-state">No active subgroup workspaces under this filter. Remember that subgroups are strictly invitation-only once you belong to a Research Domain.</div>`;
    return;
  }

  el('myProjectsList').innerHTML = list.map(p => `
    <div class="subcard">
      <div class="subcard-top">
        <div>
          <div class="badge-row">
            <span class="mono-badge">${esc(p.projectCode)}</span>
            <span class="mono-tag">${esc(p.groupCode || p.groupName)}</span>
            ${renderStagePill(p.stage)}
            <span class="role-chip">${esc(p.myProjectLevel)}</span>
          </div>
          <h3 class="subcard-title">${esc(p.title)}</h3>
          ${p.summary ? `<p class="text-muted text-sm">${esc(p.summary)}</p>` : ''}
        </div>
        <button type="button" class="btn btn-navy btn-sm" onclick="openProjectWorkspace('${escJs(p.projectId)}')">
          Open Workspace →
        </button>
      </div>
      ${(p.myCRediTRoles && p.myCRediTRoles.length) ? `
        <div class="mt-8">
          <span class="text-xs text-muted"><strong>My CRediT Roles:</strong></span>
          ${p.myCRediTRoles.map(r => `<span class="credit-chip">${esc(r)}</span>`).join('')}
        </div>
      ` : ''}
      <div class="subcard-meta">
        ${p.fundingAppId ? `<span>Grant ID: <code>${esc(p.fundingAppId)}</code> (${esc(p.fundingOutcome)})</span>` : '<span>Grant: Not yet submitted</span>'}
        ${p.targetVenue ? `<span>• Target Venue: ${esc(p.targetVenue)}</span>` : ''}
      </div>
    </div>
  `).join('');
}

function renderMyReviewsList() {
  const list = STATE.myReviewAssignments || [];
  if (list.length === 0) {
    el('myReviewsList').innerHTML = `<div class="empty-state">You have no claimed or invited peer reviews yet. Visit the Open Peer-Review Board to support colleagues across domains.</div>`;
    return;
  }

  el('myReviewsList').innerHTML = list.map(rv => `
    <div class="subcard">
      <div class="subcard-top">
        <div>
          <div class="badge-row">
            <span class="mono-badge">${esc(rv.projectCode)} • Round ${esc(rv.roundNumber)}</span>
            <span class="status-pill ${rv.status === 'Submitted' ? 'status-pill-green' : 'status-pill-amber'}">${esc(rv.status)}</span>
          </div>
          <h3 class="subcard-title">${esc(rv.proposalTitle)}</h3>
          <div class="text-xs text-muted">${esc(rv.groupName)} ${rv.reviewDeadline ? ' • Target Deadline: ' + esc(rv.reviewDeadline) : ''}</div>
        </div>
        <div class="toolbar-controls">
          <button type="button" class="btn btn-navy btn-sm" onclick="openProposalReviewModal('${escJs(rv.proposalId)}')">
            ${rv.status === 'Submitted' ? 'View / Edit Review' : 'Write Review'}
          </button>
          ${rv.status !== 'Submitted' ? `
            <button type="button" class="btn btn-ghost btn-sm" onclick="releaseReviewSlotAction('${escJs(rv.reviewId)}')">Unclaim</button>
          ` : ''}
        </div>
      </div>
    </div>
  `).join('');
}

/* ==========================================================================
 * PROJECT WORKSPACE, CRediT ROSTER, BERA ETHICS & SCOPED REMOVALS (VIEW 6)
 * ========================================================================== */
function canUserEnterProject(projectId, groupId) {
  if (!STATE.user) return false;
  if (STATE.permissions.isGlobalAdmin) return true;
  if ((STATE.permissions.ledGroupIds || []).includes(groupId)) return true;
  return (STATE.myProjects || []).some(p => p.projectId === projectId);
}

async function openProjectWorkspace(projectId, preserveTab = false) {
  try {
    const res = await apiCall('getProjectWorkspace', { projectId });
    STATE.activeProjectDetail = res;
    el('projDriveRevokeAlert').classList.add('hidden');
    renderActiveProjectWorkspace();
    switchView('projectDetail');
    if (!preserveTab) switchProjectInnerTab('roster');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderActiveProjectWorkspace() {
  const ctx = STATE.activeProjectDetail;
  if (!ctx) return;
  const p = ctx.project;
  const perms = ctx.permissions;

  el('projDetailDomainTag').textContent = `${ctx.group.groupCode} • ${ctx.group.groupName}`;
  el('projDismissedBanner').classList.toggle('hidden', !perms.isDismissedReadOnly);

  // Leave Subgroup (if user is in roster) & Delete Project (Group Leader / Global Admin)
  const isRosterMember = (ctx.roster || []).some(r => STATE.user && r.userId === STATE.user.userId);
  el('btnLeaveProject').classList.toggle('hidden', !isRosterMember);
  el('btnDeleteProjectInView').classList.toggle('hidden', !perms.canDeleteProject);

  el('projDetailCode').textContent = p.ProjectCode;
  el('projDetailStageBadge').textContent = p.Stage;
  el('projDetailTitle').textContent = p.Title;
  el('projDetailSummary').textContent = p.Summary || 'No project summary added yet.';

  const btnDrive = el('btnOpenMasterDrive');
  if (p.MasterDriveLink) {
    btnDrive.href = p.MasterDriveLink;
    btnDrive.classList.remove('hidden');
  } else {
    btnDrive.classList.add('hidden');
  }

  const btnEditMeta = el('btnEditProjectMeta');
  btnEditMeta.classList.toggle('hidden', !perms.canManageProject);
  btnEditMeta.onclick = () => openProjectModal(p, p.GroupID);

  const currentIdx = STATE.projectStages.indexOf(p.Stage);
  el('projStageStepper').innerHTML = STATE.projectStages.map((st, idx) => {
    let cls = 'stage-step';
    if (idx < currentIdx) cls += ' done';
    else if (idx === currentIdx) cls += ' current';
    if (perms.canManageProject) cls += ' clickable';
    return `<div class="${cls}" ${perms.canManageProject ? `onclick="quickChangeProjectStage('${escJs(st)}')"` : ''} title="${perms.canManageProject ? 'Click to update project lifecycle stage' : ''}">${esc(st)}</div>`;
  }).join('');

  el('projMetaStrip').innerHTML = `
    <div><strong>Grant Portal (<a href="${esc(ctx.fundingPortalUrl)}" target="_blank" rel="noopener">funding.tereconet.com</a>):</strong> ${p.FundingAppID ? `<code>${esc(p.FundingAppID)}</code> — ${esc(p.FundingOutcome)}` : `<span class="text-muted">${esc(p.FundingOutcome || 'Not Yet Submitted')}</span>`}</div>
    <div><strong>Target Venue:</strong> ${esc(p.TargetVenue || '—')}</div>
    <div><strong>Submitted:</strong> ${esc(p.SubmissionDate || '—')}</div>
    <div><strong>Final DOI:</strong> ${p.FinalDOI ? `<a href="${esc(formatDoiUrl(p.FinalDOI))}" target="_blank" rel="noopener">${esc(p.FinalDOI)} ↗</a>` : '—'}</div>
  `;

  renderProjectRosterTab(ctx);
  renderProjectTasksTab(ctx);
  renderProjectLinksTab(ctx);
  renderProjectDecisionsTab(ctx);
  renderProjectProposalsTab(ctx);
}

async function quickChangeProjectStage(newStage) {
  const ctx = STATE.activeProjectDetail;
  if (!ctx || newStage === ctx.project.Stage) return;

  if (newStage.startsWith('3.')) {
    const ok = confirm('Move project to "3. Funding Application"?\n\nReminder: Applications submitted to funding.tereconet.com undergo a separate, independent double-blind review process, and funding decisions depend strictly on that evaluation.');
    if (!ok) return;
  } else if (newStage.startsWith('6.')) {
    const ok = confirm('Move project to "6. Completed / Dismissed"?\n\nThis will archive the workspace into Read-Only mode for regular project members.');
    if (!ok) return;
  }

  try {
    await apiCall('saveProject', { projectId: ctx.project.ProjectID, stage: newStage });
    showToast('Project lifecycle updated to ' + newStage, 'success');
    await openProjectWorkspace(ctx.project.ProjectID, true);
    await loadAuthenticatedWorkspace(true);
    await loadPublicBootstrap(true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function acknowledgeProjectEthicsAction() {
  const ctx = STATE.activeProjectDetail;
  if (!ctx) return;
  try {
    const res = await apiCall('acknowledgeProjectEthics', { projectId: ctx.project.ProjectID });
    showToast(res.message, 'success');
    await openProjectWorkspace(ctx.project.ProjectID, true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function leaveCurrentProjectAction() {
  const ctx = STATE.activeProjectDetail;
  if (!ctx) return;
  if (!confirm(`Voluntarily leave subgroup "${ctx.project.ProjectCode}: ${ctx.project.Title}"?`)) return;
  try {
    const res = await apiCall('leaveProject', { projectId: ctx.project.ProjectID });
    showToast(res.message, 'success');
    await loadAuthenticatedWorkspace(false);
    await loadPublicBootstrap(true);
    switchView('workspace');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function confirmDeleteProjectAction(projectId, projectCode, fromProjectView = false) {
  const typed = prompt(`PERMANENT DELETION: Type "${projectCode}" to permanently delete this subgroup workspace and all its roster, tasks, links, proposals, and peer reviews:`);
  if (typed === null) return;
  if (typed.trim().toUpperCase() !== String(projectCode).toUpperCase()) {
    showToast('Project code did not match. Deletion cancelled.', 'error');
    return;
  }
  try {
    const res = await apiCall('deleteProject', { projectId });
    showToast(res.message, 'success');
    await loadPublicBootstrap(true);
    await loadAuthenticatedWorkspace(true);
    if (fromProjectView) {
      switchView(STATE.permissions.isGroupLeader || STATE.permissions.isGlobalAdmin ? 'domainAdmin' : 'workspace');
    } else if (STATE.currentView === 'domainAdmin' && STATE.activeManagedDomainDetail) {
      await loadManagedDomainDetail(STATE.activeManagedDomainDetail.group.GroupID);
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* --- PROJECT TAB A: ROSTER, 14-ROLE CRediT & BERA ETHICS --- */
function renderProjectRosterTab(ctx) {
  const perms = ctx.permissions;
  el('projAuthorshipNoteBox').innerHTML = `<strong>Authorship, CRediT &amp; BERA Ethical Guidelines Agreement:</strong> ${esc(ctx.project.AuthorshipNote || 'Authorship order and CRediT roles follow ANSI/NISO Z39.104 and BERA Ethical Guidelines.')}`;

  const myRow = (ctx.roster || []).find(r => STATE.user && r.userId === STATE.user.userId);
  el('btnAcknowledgeEthics').classList.toggle('hidden', !myRow || Boolean(myRow.ethicsAcknowledgedAt) || perms.isDismissedReadOnly);

  const btnAuthNote = el('btnEditAuthorshipNote');
  btnAuthNote.classList.toggle('hidden', !perms.canManageProject);
  btnAuthNote.onclick = () => openProjectModal(ctx.project, ctx.project.GroupID);

  const btnAddMem = el('btnAddProjectMember');
  btnAddMem.classList.toggle('hidden', !perms.canManageProject);
  btnAddMem.onclick = () => openProjectMemberModal(null);

  const roster = (ctx.roster || []).slice().sort((a, b) => {
    const ao = Number(a.authorshipOrder || 999);
    const bo = Number(b.authorshipOrder || 999);
    return ao - bo;
  });

  if (roster.length === 0) {
    el('projRosterTableWrap').innerHTML = `<div class="empty-state">No project members assigned yet.</div>`;
    return;
  }

  el('projRosterTableWrap').innerHTML = `
    <table class="data-table">
      <thead>
        <tr>
          <th>Order</th>
          <th>Researcher</th>
          <th>Level &amp; Consent Status</th>
          <th>ANSI/NISO CRediT Contributor Roles</th>
          <th>Ethics &amp; Role Note</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${roster.map(m => {
          const isSelf = STATE.user && STATE.user.userId === m.userId;
          const canEditRow = perms.canManageProject || (isSelf && !perms.isDismissedReadOnly && m.status === 'Active');
          const statusCls = m.status === 'Active' ? 'status-pill-green' : (m.status === 'PendingConsent' ? 'status-pill-amber' : 'status-pill-slate');
          return `
            <tr>
              <td class="mono-num">${esc(m.authorshipOrder || '—')}</td>
              <td>
                <div style="font-weight:700;color:#0B2545;">${esc(m.displayName)}</div>
                <div class="text-xs text-muted">${esc(m.affiliation)}</div>
              </td>
              <td>
                <span class="role-chip">${esc(m.projectLevel)}</span>
                <div style="margin-top:5px;"><span class="status-pill ${statusCls}">${m.status === 'PendingConsent' ? 'Invited (Pending Agree)' : esc(m.status)}</span></div>
              </td>
              <td>
                ${(m.creditRoles && m.creditRoles.length)
                  ? m.creditRoles.map(cr => `<span class="credit-chip">${esc(cr)}</span>`).join('')
                  : '<span class="text-xs text-muted">No CRediT roles checked yet</span>'}
              </td>
              <td class="text-xs">
                ${m.ethicsAcknowledgedAt
                  ? `<div style="color:#047857;font-weight:700;">✓ Ethics Ack: ${esc(m.ethicsAcknowledgedAt)}</div>`
                  : `<div class="text-muted">Ethics Ack: Pending</div>`}
                ${m.customRoleNote ? `<div class="mt-8" style="color:#334155;">${esc(m.customRoleNote)}</div>` : ''}
              </td>
              <td>
                <div class="toolbar-controls">
                  ${canEditRow ? `<button type="button" class="btn btn-outline btn-xs" onclick="editProjectMemberById('${escJs(m.projMemberId)}')">Edit CRediT</button>` : ''}
                  ${perms.canManageProject ? `<button type="button" class="btn btn-danger btn-xs" onclick="removeProjectMemberAction('${escJs(m.projMemberId)}', '${escJs(m.displayName)}', '${escJs(m.status)}')">${m.status === 'PendingConsent' ? 'Cancel Invite' : 'Remove'}</button>` : ''}
                </div>
              </td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
  `;
}

/* --- PROJECT TAB B: CRediT-TAGGED TASKS & MILESTONES --- */
function renderProjectTasksTab(ctx) {
  const canPost = ctx.permissions.canPostUpdates;
  const btnAdd = el('btnAddTaskMilestone');
  btnAdd.classList.toggle('hidden', !canPost);
  btnAdd.onclick = () => openProjectUpdateModal('TaskMilestone', null);

  const tasks = (ctx.updates || []).filter(u => u.itemType === 'TaskMilestone');
  if (tasks.length === 0) {
    el('projTasksList').innerHTML = `<div class="empty-state">No CRediT tasks or milestones logged yet. Break project deliverables into CRediT-tagged milestones to track contributions transparently.</div>`;
    return;
  }

  el('projTasksList').innerHTML = tasks.map(t => {
    const canModify = ctx.permissions.canManageProject || (STATE.user && STATE.user.userId === t.createdBy && canPost);
    const pillClass = t.taskStatus === 'Completed' ? 'status-pill-green' : (t.taskStatus === 'In Progress' ? 'status-pill-blue' : 'status-pill-amber');
    return `
      <div class="subcard">
        <div class="subcard-top">
          <div>
            <div class="badge-row">
              <span class="status-pill ${pillClass}">${esc(t.taskStatus || 'Planned')}</span>
              ${t.dueDate ? `<span class="mono-tag">Due: ${esc(t.dueDate)}</span>` : ''}
            </div>
            <h3 class="subcard-title">${esc(t.title)}</h3>
          </div>
          <div class="toolbar-controls">
            ${canPost ? `<button type="button" class="btn btn-outline btn-xs" onclick="editProjectUpdateById('${escJs(t.itemId)}')">Edit</button>` : ''}
            ${canModify ? `<button type="button" class="btn btn-danger btn-xs" onclick="deleteProjectUpdateAction('${escJs(t.itemId)}')">Delete</button>` : ''}
          </div>
        </div>
        ${t.urlOrNote ? `<div class="text-sm pre-line mt-8">${linkifyText(t.urlOrNote)}</div>` : ''}
        ${(t.creditRoles && t.creditRoles.length) ? `
          <div class="mt-8">
            <span class="text-xs text-muted"><strong>CRediT Taxonomy:</strong></span>
            ${t.creditRoles.map(cr => `<span class="credit-chip credit-chip-blue">${esc(cr)}</span>`).join('')}
          </div>
        ` : ''}
        <div class="subcard-meta">
          <span><strong>Assigned To:</strong> ${esc((t.assignedNames || []).join(', ') || 'All / Unassigned')}</span>
          <span>•</span>
          <span>Logged by ${esc(t.createdByName)} on ${esc(t.createdAt)}</span>
        </div>
      </div>
    `;
  }).join('');
}

/* --- PROJECT TAB C: PINNED GOOGLE DRIVE & DOCS LINKS --- */
function renderProjectLinksTab(ctx) {
  const canPost = ctx.permissions.canPostUpdates;
  const btnAdd = el('btnAddPinnedLink');
  btnAdd.classList.toggle('hidden', !canPost);
  btnAdd.onclick = () => openProjectUpdateModal('Link', null);

  const links = (ctx.updates || []).filter(u => u.itemType === 'Link');
  if (links.length === 0) {
    el('projLinksList').innerHTML = `<div class="empty-state">No working links pinned yet. Pin your Literature Matrix, Instrument Folder, Ethics Forms, or Manuscript Google Doc here.</div>`;
    return;
  }

  el('projLinksList').innerHTML = links.map(l => {
    const canModify = ctx.permissions.canManageProject || (STATE.user && STATE.user.userId === l.createdBy && canPost);
    return `
      <div class="subcard">
        <div class="subcard-top">
          <div>
            <h3 class="subcard-title" style="margin-top:0;">${esc(l.title)}</h3>
            ${(l.creditRoles && l.creditRoles.length) ? `<div>${l.creditRoles.map(cr => `<span class="credit-chip">${esc(cr)}</span>`).join('')}</div>` : ''}
          </div>
          <div class="toolbar-controls">
            <a href="${esc(l.urlOrNote)}" target="_blank" rel="noopener" class="btn btn-navy btn-xs">Open Document ↗</a>
            ${canModify ? `
              <button type="button" class="btn btn-outline btn-xs" onclick="editProjectUpdateById('${escJs(l.itemId)}')">Edit</button>
              <button type="button" class="btn btn-danger btn-xs" onclick="deleteProjectUpdateAction('${escJs(l.itemId)}')">Delete</button>
            ` : ''}
          </div>
        </div>
        <div class="subcard-meta">
          <span>Pinned by ${esc(l.createdByName)} on ${esc(l.createdAt)}</span>
          ${l.shareConfirmed ? '<span>• ✓ Drive Sharing Confirmed</span>' : ''}
        </div>
      </div>
    `;
  }).join('');
}

/* --- PROJECT TAB D: MEETING DECISION LOGS --- */
function renderProjectDecisionsTab(ctx) {
  const canPost = ctx.permissions.canPostUpdates;
  const btnAdd = el('btnAddDecisionLog');
  btnAdd.classList.toggle('hidden', !canPost);
  btnAdd.onclick = () => openProjectUpdateModal('Decision', null);

  const decisions = (ctx.updates || []).filter(u => u.itemType === 'Decision');
  if (decisions.length === 0) {
    el('projDecisionsList').innerHTML = `<div class="empty-state">No meeting decisions recorded yet. Summarize 3–4 key bullet points after Zalo/Zoom calls so decisions never get buried in chat.</div>`;
    return;
  }

  el('projDecisionsList').innerHTML = decisions.map(d => {
    const canModify = ctx.permissions.canManageProject || (STATE.user && STATE.user.userId === d.createdBy && canPost);
    return `
      <div class="subcard">
        <div class="subcard-top">
          <div>
            <span class="mono-badge">Meeting Date: ${esc(d.dueDate || d.createdAt)}</span>
            <h3 class="subcard-title">${esc(d.title)}</h3>
          </div>
          ${canModify ? `
            <div class="toolbar-controls">
              <button type="button" class="btn btn-outline btn-xs" onclick="editProjectUpdateById('${escJs(d.itemId)}')">Edit</button>
              <button type="button" class="btn btn-danger btn-xs" onclick="deleteProjectUpdateAction('${escJs(d.itemId)}')">Delete</button>
            </div>
          ` : ''}
        </div>
        <div class="text-sm pre-line mt-8">${esc(d.urlOrNote)}</div>
        <div class="subcard-meta">
          <span>Recorded by ${esc(d.createdByName)}</span>
        </div>
      </div>
    `;
  }).join('');
}

/* --- PROJECT TAB E: PROPOSALS, NAMED PEER REVIEW & TRGARS GRANT EXPORT --- */
function renderProjectProposalsTab(ctx) {
  const perms = ctx.permissions;
  el('projFundingDisclaimerBox').innerHTML = `<strong>Note on Funding Decisions:</strong> ${esc(ctx.fundingDisclaimer || 'Advancing to the Funding Application stage is at the Project Leader\'s discretion. Applications on funding.tereconet.com are separately reviewed via double-blind evaluation.')}`;

  const btnNewProp = el('btnCreateProposalRound');
  btnNewProp.classList.toggle('hidden', !perms.canManageProject);
  btnNewProp.onclick = () => openProposalModal(null);

  const proposals = (ctx.proposals || []).slice().sort((a, b) => Number(b.roundNumber) - Number(a.roundNumber));
  if (proposals.length === 0) {
    el('projProposalsContainer').innerHTML = `<div class="empty-state">No in-system proposal rounds drafted yet. Click "+ Draft New Proposal Round" when ready for collegial cross-domain peer review.</div>`;
    return;
  }

  el('projProposalsContainer').innerHTML = proposals.map(pr => {
    const statusCls = pr.reviewCallStatus === 'OpenCall' ? 'status-pill-green' : (pr.reviewCallStatus === 'InviteOnly' ? 'status-pill-blue' : 'status-pill-slate');
    const submittedCount = (pr.reviews || []).filter(r => r.status === 'Submitted').length;
    const canDeleteProp = perms.isAdminOrGroupLeader || (perms.canManageProject && submittedCount === 0);

    const reviewsHtml = (pr.reviews || []).length === 0
      ? `<div class="text-sm text-muted mt-12">No reviewers claimed or assigned yet.</div>`
      : `<div class="stack-list mt-12">
          ${pr.reviews.map(rv => `
            <div class="subcard" style="background:#FFFFFF;">
              <div class="subcard-top">
                <div>
                  <strong>${esc(rv.reviewerName)}</strong>
                  ${rv.reviewerAffiliation ? `<span class="text-xs text-muted"> (${esc(rv.reviewerAffiliation)})</span>` : ''}
                  <span class="mono-tag">${esc(rv.assignType)}</span>
                </div>
                <div class="toolbar-controls">
                  <span class="status-pill ${rv.status === 'Submitted' ? 'status-pill-green' : 'status-pill-amber'}">${esc(rv.status)}</span>
                  ${rv.status === 'Submitted' ? `<span class="mono-tag">${esc(rv.readinessSignal)}</span>` : ''}
                  ${((perms.canManageProject && rv.status !== 'Submitted') || perms.isAdminOrGroupLeader) ? `
                    <button type="button" class="btn btn-danger btn-xs" onclick="releaseReviewSlotAction('${escJs(rv.reviewId)}', true)">${rv.status === 'Submitted' ? 'Delete Review' : 'Release Slot'}</button>
                  ` : ''}
                </div>
              </div>
              ${rv.status === 'Submitted' ? `
                <div class="text-sm mt-8 pre-line"><strong>Strengths:</strong>\n${esc(rv.strengths)}</div>
                ${rv.gaps ? `<div class="text-sm mt-8 pre-line"><strong>Conceptual / Methodological Gaps:</strong>\n${esc(rv.gaps)}</div>` : ''}
                <div class="text-sm mt-8 pre-line"><strong>Actionable Suggestions:</strong>\n${esc(rv.suggestions)}</div>
                ${rv.annotatedDriveLink ? `<div class="mt-8"><a href="${esc(rv.annotatedDriveLink)}" target="_blank" rel="noopener" class="btn btn-outline btn-xs">Open Annotated Google Doc ↗</a></div>` : ''}
                <div class="subcard-meta"><span>Submitted on ${esc(rv.submittedAt)}</span></div>
              ` : `<div class="text-xs text-muted mt-8">Assigned on ${esc(rv.assignedAt)} — awaiting submission.</div>`}
            </div>
          `).join('')}
        </div>`;

    return `
      <div class="subcard" style="padding:20px;">
        <div class="subcard-top">
          <div>
            <div class="badge-row">
              <span class="mono-badge">Round ${esc(pr.roundNumber)}</span>
              <span class="status-pill ${statusCls}">${esc(pr.reviewCallStatus)}</span>
              <span class="mono-tag">Max Reviewers: ${pr.maxReviewers}</span>
              ${pr.reviewDeadline ? `<span class="mono-tag">Deadline: ${esc(pr.reviewDeadline)}</span>` : ''}
            </div>
            <h3 class="section-title mt-8">${esc(pr.title)}</h3>
          </div>
          <div class="toolbar-controls">
            <button type="button" class="btn btn-outline btn-xs" onclick="openProposalReviewModal('${escJs(pr.proposalId)}')">Read Full Text</button>
            <button type="button" class="btn btn-outline btn-xs" onclick="openGrantExportModal('${escJs(pr.proposalId)}')">Copy for Grant</button>
            ${perms.canManageProject ? `
              <button type="button" class="btn btn-outline btn-xs" onclick="editProposalById('${escJs(pr.proposalId)}')">Edit</button>
              <button type="button" class="btn btn-outline btn-xs" onclick="openDirectReviewerModal('${escJs(pr.proposalId)}')">+ Direct Reviewer</button>
            ` : ''}
            ${perms.isAdminOrGroupLeader ? `
              <button type="button" class="btn btn-navy btn-xs" onclick="openBroadcastCallEmailModal('${escJs(pr.proposalId)}')">
                ✉ Email Broadcast Call
              </button>
            ` : ''}
            ${canDeleteProp ? `
              <button type="button" class="btn btn-danger btn-xs" onclick="deleteProposalAction('${escJs(pr.proposalId)}', '${escJs(pr.roundNumber)}')">Delete</button>
            ` : ''}
          </div>
        </div>

        ${pr.lastBroadcastAt ? `<div class="text-xs text-muted mt-8">Last cross-domain email broadcast sent by Group Leader / Admin on <strong>${esc(pr.lastBroadcastAt)}</strong></div>` : ''}
        ${pr.suppDriveLink ? `<div class="mt-8"><a href="${esc(pr.suppDriveLink)}" target="_blank" rel="noopener" class="text-sm">Supplementary Google Drive Document ↗</a></div>` : ''}

        <div style="margin-top:16px;padding-top:14px;border-top:1px solid #CBD5E1;">
          <div class="eyebrow">Named Collegial Peer Reviews (${submittedCount} / ${pr.maxReviewers} Submitted)</div>
          ${reviewsHtml}
        </div>
      </div>
    `;
  }).join('');
}

/* ==========================================================================
 * PROJECT, ROSTER, PROPOSAL & GRANT EXPORT MODALS
 * ========================================================================== */
function renderCRediTCheckboxesHtml(selectedList = [], inputName = 'creditRoles') {
  const selectedSet = new Set(selectedList || []);
  return `
    <div class="credit-grid">
      ${STATE.creditRoles.map(role => `
        <label class="credit-check-item">
          <input type="checkbox" name="${esc(inputName)}" value="${esc(role)}" ${selectedSet.has(role) ? 'checked' : ''} />
          <span>${esc(role)}</span>
        </label>
      `).join('')}
    </div>
  `;
}

function getCheckedValues(formEl, name) {
  return Array.from(formEl.querySelectorAll(`input[name="${name}"]:checked`)).map(cb => cb.value);
}

function openProjectModal(existingProj = null, defaultGroupId = '') {
  const isEdit = Boolean(existingProj);
  const p = existingProj || {};
  const isAdminOrGL = STATE.permissions.isGlobalAdmin || STATE.permissions.isGroupLeader;

  let leaderPickerHtml = '';
  if (!isEdit && STATE.activeManagedDomainDetail && STATE.activeManagedDomainDetail.group.GroupID === defaultGroupId) {
    const activeDomainMems = (STATE.activeManagedDomainDetail.members || []).filter(m => m.inviteStatus === 'Active' && m.userId);
    leaderPickerHtml = `
      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Appoint Initial Project Leader (Active Domain Member)</label>
          <select name="leaderUserId" class="form-select">
            <option value="">— Assign later —</option>
            ${activeDomainMems.map(m => `<option value="${esc(m.userId)}">${esc(m.displayName)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group" style="justify-content:center;">
          <label class="credit-check-item" style="margin-top:20px;font-weight:600;">
            <input type="checkbox" name="sendEmail" checked />
            <span>Send appointment email from tereconet.management@gmail.com</span>
          </label>
        </div>
      </div>
    `;
  }

  openModal(isEdit ? `Edit Project Details (${p.ProjectCode})` : 'Create New Invitation-Only Subgroup Workspace', `
    <form id="formSaveProject" class="form-grid">
      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Project Code</label>
          <input type="text" name="projectCode" class="form-input" value="${esc(p.ProjectCode || '')}" placeholder="Auto-generated if blank (e.g. TERG-P01)" />
        </div>
        <div class="form-group">
          <label class="form-label">Lifecycle Stage</label>
          <select name="stage" class="form-select">
            ${STATE.projectStages.map(st => `<option value="${esc(st)}" ${p.Stage === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">Project / Topic Title *</label>
        <input type="text" name="title" class="form-input" required value="${esc(p.Title || '')}" />
      </div>

      <div class="form-group">
        <label class="form-label">Concise Public Project Summary</label>
        <textarea name="summary" class="form-textarea">${esc(p.Summary || '')}</textarea>
      </div>

      <div class="form-group">
        <label class="form-label">Master Google Drive Folder URL (Confidential to Active Subgroup)</label>
        <div style="display:flex;gap:8px;">
          <input type="url" name="masterDriveLink" id="inpMasterDriveUrl" class="form-input" style="flex:1;" value="${esc(p.MasterDriveLink || '')}" placeholder="https://drive.google.com/drive/folders/..." />
          <button type="button" class="btn btn-outline btn-sm" onclick="testUrlInput('inpMasterDriveUrl')">Test Link ↗</button>
        </div>
        <label class="share-guard-box mt-8">
          <input type="checkbox" name="masterDriveShareConfirmed" ${p.MasterDriveLink ? 'checked' : ''} />
          <span><strong>Sharing Reminder:</strong> I confirm this Google Drive folder is shared strictly with active subgroup collaborators.</span>
        </label>
      </div>

      <div class="form-group">
        <label class="form-label">Authorship, CRediT &amp; BERA Ethical Guidelines Agreement Note</label>
        <textarea name="authorshipNote" class="form-textarea" style="min-height:70px;">${esc(p.AuthorshipNote || 'Authorship and contributor roles follow the 14-role ANSI/NISO CRediT taxonomy and BERA Ethical Guidelines, reviewed collaboratively at major project milestones.')}</textarea>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Grant Application ID (funding.tereconet.com)</label>
          <input type="text" name="fundingAppId" class="form-input" value="${esc(p.FundingAppID || '')}" placeholder="e.g., TESS-2026-014" />
        </div>
        <div class="form-group">
          <label class="form-label">Grant Funding Outcome</label>
          <select name="fundingOutcome" class="form-select">
            ${['Not Yet Submitted', 'Submitted – Under Grant Review', 'Funded', 'Self-Funded / Non-Grant', 'Not Funded'].map(opt =>
              `<option value="${esc(opt)}" ${p.FundingOutcome === opt ? 'selected' : ''}>${esc(opt)}</option>`
            ).join('')}
          </select>
        </div>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Target Journal / Edited Volume</label>
          <input type="text" name="targetVenue" class="form-input" value="${esc(p.TargetVenue || '')}" placeholder="e.g., System / TESOL Quarterly / Edited Volume" />
        </div>
        <div class="form-group">
          <label class="form-label">Manuscript Submission Date (dd/mm/yyyy)</label>
          <input type="text" name="submissionDate" class="form-input" value="${esc(p.SubmissionDate || '')}" placeholder="dd/mm/yyyy" />
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">Final Published DOI or URL</label>
        <input type="text" name="finalDOI" class="form-input" value="${esc(p.FinalDOI || '')}" placeholder="e.g., 10.1016/j.system.2026..." />
      </div>

      ${leaderPickerHtml}

      <div class="modal-footer-btns">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-navy">${isEdit ? 'Save Project Changes' : 'Create Project Workspace'}</button>
      </div>
    </form>
  `, true);

  el('formSaveProject').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const payload = {
        projectId: isEdit ? p.ProjectID : '',
        groupId: isEdit ? p.GroupID : defaultGroupId,
        projectCode: fd.get('projectCode'),
        stage: fd.get('stage'),
        title: fd.get('title'),
        summary: fd.get('summary'),
        masterDriveLink: fd.get('masterDriveLink'),
        masterDriveShareConfirmed: fd.get('masterDriveShareConfirmed') === 'on',
        authorshipNote: fd.get('authorshipNote'),
        fundingAppId: fd.get('fundingAppId'),
        fundingOutcome: fd.get('fundingOutcome'),
        targetVenue: fd.get('targetVenue'),
        submissionDate: fd.get('submissionDate'),
        finalDOI: fd.get('finalDOI')
      };
      if (!isEdit && fd.get('leaderUserId')) {
        payload.leaderUserId = fd.get('leaderUserId');
        payload.sendEmail = isAdminOrGL && (fd.get('sendEmail') === 'on');
      }
      const res = await apiCall('saveProject', payload);
      closeModal();
      showToast(res.message, 'success');
      await loadPublicBootstrap(true);
      await loadAuthenticatedWorkspace(true);
      if (isEdit) {
        await openProjectWorkspace(p.ProjectID, true);
      } else if (STATE.currentView === 'domainAdmin' && defaultGroupId) {
        await loadManagedDomainDetail(defaultGroupId);
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

function editProjectMemberById(projMemberId) {
  const ctx = STATE.activeProjectDetail;
  if (!ctx) return;
  const mem = (ctx.roster || []).find(m => m.projMemberId === projMemberId);
  if (mem) openProjectMemberModal(mem);
}

function openProjectMemberModal(existingMem = null) {
  const ctx = STATE.activeProjectDetail;
  if (!ctx) return;
  const isEdit = Boolean(existingMem);
  const perms = ctx.permissions;
  const candidates = ctx.domainCandidates || [];

  if (!isEdit && candidates.length === 0) {
    showToast('All active members of this Research Domain are already invited/assigned to this subgroup (approve or invite more researchers into the Domain first).', 'error');
    return;
  }

  openModal(isEdit ? `Edit CRediT Roles: ${existingMem.displayName}` : 'Invite Active Domain Member to Subgroup', `
    <form id="formProjectMember" class="form-grid">
      ${!isEdit ? `
        <div class="callout-note">
          <strong>Invitation-Only Subgroup Handshake:</strong> Invited researchers will see an invitation banner in their workspace and must click <strong>Agree &amp; Acknowledge Ethics</strong> before accessing confidential subgroup Drive links.
        </div>
        <div class="form-group">
          <label class="form-label">Select Active Domain Member *</label>
          <select name="userId" class="form-select" required>
            ${candidates.map(c => `<option value="${esc(c.userId)}">${esc(c.displayName)}${c.affiliation ? ' — ' + esc(c.affiliation) : ''}</option>`).join('')}
          </select>
        </div>
      ` : `<input type="hidden" name="userId" value="${esc(existingMem.userId)}" />`}

      ${perms.canManageProject ? `
        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label">Project Permission Level</label>
            <select name="projectLevel" class="form-select">
              <option value="Member" ${(!isEdit || existingMem.projectLevel === 'Member') ? 'selected' : ''}>Member</option>
              <option value="ProjectLeader" ${(isEdit && existingMem.projectLevel === 'ProjectLeader') ? 'selected' : ''}>Project Leader (Co-Lead allowed)</option>
            </select>
          </div>
          ${(isEdit && existingMem.status !== 'PendingConsent') ? `
            <div class="form-group">
              <label class="form-label">Participation Status</label>
              <select name="status" class="form-select">
                ${['Active', 'Observer', 'Alumni', 'Inactive'].map(s =>
                  `<option value="${s}" ${(existingMem.status === s) ? 'selected' : ''}>${s}</option>`
                ).join('')}
              </select>
            </div>
          ` : `<div></div>`}
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label">Provisional Authorship Order</label>
            <input type="text" name="authorshipOrder" class="form-input" value="${esc(isEdit ? existingMem.authorshipOrder : '')}" placeholder="e.g., 1, 2, 3…" />
          </div>
          <div class="form-group">
            <label class="form-label">Custom Role Note (optional)</label>
            <input type="text" name="customRoleNote" class="form-input" value="${esc(isEdit ? existingMem.customRoleNote : '')}" placeholder="e.g., Corresponding Author / Senior Advisor" />
          </div>
        </div>
      ` : `
        <div class="form-group">
          <label class="form-label">Custom Role Note (optional)</label>
          <input type="text" name="customRoleNote" class="form-input" value="${esc(isEdit ? existingMem.customRoleNote : '')}" />
        </div>
      `}

      <div class="form-group">
        <label class="form-label">ANSI/NISO CRediT Taxonomy Roles (check all applicable)</label>
        ${renderCRediTCheckboxesHtml(isEdit ? existingMem.creditRoles : [], 'memberCredits')}
      </div>

      ${(!isEdit && perms.isAdminOrGroupLeader) ? `
        <div class="stack-list-sm">
          <label class="credit-check-item" style="font-weight:600;">
            <input type="checkbox" name="directAllocate" />
            <span>Domain Leader / Admin Override: Directly allocate as Active without waiting for "Agree" click</span>
          </label>
          <label class="credit-check-item" style="font-weight:600;">
            <input type="checkbox" name="sendEmail" checked />
            <span>Send subgroup notification email from tereconet.management@gmail.com</span>
          </label>
        </div>
      ` : ''}

      <div class="modal-footer-btns">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-navy">${isEdit ? 'Save CRediT Attribution' : 'Send Subgroup Invitation'}</button>
      </div>
    </form>
  `, true);

  el('formProjectMember').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const credits = getCheckedValues(e.target, 'memberCredits');
    try {
      const payload = {
        projectId: ctx.project.ProjectID,
        userId: fd.get('userId'),
        creditRoles: credits,
        customRoleNote: fd.get('customRoleNote')
      };
      if (perms.canManageProject) {
        payload.projectLevel = fd.get('projectLevel');
        if (fd.get('status')) payload.status = fd.get('status');
        payload.authorshipOrder = fd.get('authorshipOrder');
      }
      if (!isEdit && perms.isAdminOrGroupLeader) {
        payload.directAllocate = fd.get('directAllocate') === 'on';
        payload.sendEmail = fd.get('sendEmail') === 'on';
      }
      const res = await apiCall('saveProjectMember', payload);
      closeModal();
      showToast(res.message, 'success');
      await openProjectWorkspace(ctx.project.ProjectID, true);
      await loadPublicBootstrap(true);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

async function removeProjectMemberAction(projMemberId, memberName, status) {
  const msg = status === 'PendingConsent'
    ? `Cancel pending subgroup invitation for ${memberName}?`
    : `Remove ${memberName} from this subgroup roster?\n\n(Tip: To preserve historical attribution when someone steps back, you can also set their status to "Observer" or "Alumni" via Edit CRediT.)`;
  if (!confirm(msg)) return;

  try {
    const res = await apiCall('removeProjectMember', { projMemberId });
    showToast(res.message, 'success');
    await openProjectWorkspace(STATE.activeProjectDetail.project.ProjectID, true);
    await loadPublicBootstrap(true);

    // Show Google Drive Sharing Revocation Guardrail if an active member was removed
    if (!res.wasPending) {
      const alertBox = el('projDriveRevokeAlert');
      alertBox.classList.remove('hidden');
      alertBox.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <div>
            <strong>Google Drive Security Reminder:</strong> <strong>${esc(memberName)}</strong> has been removed from this portal workspace. Please also review your Google Drive folder sharing settings to revoke direct file access if needed.
          </div>
          ${res.masterDriveLink ? `<a href="${esc(res.masterDriveLink)}" target="_blank" rel="noopener" class="btn btn-navy btn-xs">Review Master Drive Sharing ↗</a>` : ''}
        </div>
      `;
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* --- WORKSPACE UPDATES MODAL --- */
function editProjectUpdateById(itemId) {
  const ctx = STATE.activeProjectDetail;
  if (!ctx) return;
  const item = (ctx.updates || []).find(u => u.itemId === itemId);
  if (item) openProjectUpdateModal(item.itemType, item);
}

function openProjectUpdateModal(itemType, existingItem = null) {
  const ctx = STATE.activeProjectDetail;
  if (!ctx) return;
  const isEdit = Boolean(existingItem);
  const it = existingItem || {};
  const activeRoster = (ctx.roster || []).filter(m => m.status === 'Active');

  const headings = {
    TaskMilestone: isEdit ? 'Edit CRediT Task / Milestone' : 'Add CRediT Task / Milestone',
    Link: isEdit ? 'Edit Pinned Drive / Docs Link' : 'Pin Shared Google Drive / Docs Link',
    Decision: isEdit ? 'Edit Meeting Decision Log' : 'Log Meeting Decision Summary'
  };
  const assignedSet = new Set(it.assignedUserIds || []);

  openModal(headings[itemType] || 'Workspace Item', `
    <form id="formProjectUpdate" class="form-grid">
      <div class="form-group">
        <label class="form-label">${itemType === 'Link' ? 'Document / Folder Label *' : (itemType === 'Decision' ? 'Meeting Topic / Header *' : 'Task / Milestone Title *')}</label>
        <input type="text" name="title" class="form-input" required value="${esc(it.title || '')}" placeholder="${itemType === 'Link' ? 'e.g., Shared Literature Matrix (Google Sheet)' : (itemType === 'Decision' ? 'e.g., Subgroup Call #2: Research Questions Finalized' : 'e.g., Draft semi-structured interview protocol')}" />
      </div>

      ${itemType === 'Link' ? `
        <div class="form-group">
          <label class="form-label">Google Drive / Docs / External HTTPS URL *</label>
          <div style="display:flex;gap:8px;">
            <input type="url" name="urlOrNote" id="inpPinnedItemUrl" class="form-input" style="flex:1;" required value="${esc(it.urlOrNote || '')}" placeholder="https://docs.google.com/document/d/..." />
            <button type="button" class="btn btn-outline btn-sm" onclick="testUrlInput('inpPinnedItemUrl')">Test Link ↗</button>
          </div>
          <label class="share-guard-box mt-8">
            <input type="checkbox" name="shareConfirmed" ${it.shareConfirmed ? 'checked' : ''} />
            <span><strong>Sharing Reminder:</strong> I have checked that link sharing permissions are enabled for subgroup collaborators.</span>
          </label>
        </div>
      ` : `
        <div class="form-group">
          <label class="form-label">${itemType === 'Decision' ? 'Key Decisions & Action Items *' : 'Deliverable Notes / Optional Drive Deliverable Link'}</label>
          <textarea name="urlOrNote" class="form-textarea" ${itemType === 'Decision' ? 'required' : ''}>${esc(it.urlOrNote || '')}</textarea>
        </div>
      `}

      ${itemType === 'TaskMilestone' ? `
        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label">Task Status</label>
            <select name="taskStatus" class="form-select">
              ${['Planned', 'In Progress', 'Completed'].map(s => `<option value="${s}" ${it.taskStatus === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Target Due Date (dd/mm/yyyy)</label>
            <input type="text" name="dueDate" class="form-input" value="${esc(it.dueDate || '')}" placeholder="dd/mm/yyyy" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Assigned Team Members</label>
          <div class="credit-grid">
            ${activeRoster.map(m => `
              <label class="credit-check-item">
                <input type="checkbox" name="assignedUsers" value="${esc(m.userId)}" ${assignedSet.has(m.userId) ? 'checked' : ''} />
                <span>${esc(m.displayName)}</span>
              </label>
            `).join('')}
          </div>
        </div>
      ` : ''}

      ${itemType === 'Decision' ? `
        <div class="form-group">
          <label class="form-label">Meeting Date (dd/mm/yyyy)</label>
          <input type="text" name="dueDate" class="form-input" value="${esc(it.dueDate || todayDDMMYYYYClient())}" placeholder="dd/mm/yyyy" />
        </div>
      ` : ''}

      ${itemType !== 'Decision' ? `
        <div class="form-group">
          <label class="form-label">Associated CRediT Taxonomy Roles</label>
          ${renderCRediTCheckboxesHtml(it.creditRoles || [], 'itemCredits')}
        </div>
      ` : ''}

      <div class="modal-footer-btns">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-navy">${isEdit ? 'Save Changes' : 'Save to Workspace'}</button>
      </div>
    </form>
  `, itemType === 'TaskMilestone');

  el('formProjectUpdate').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await apiCall('saveProjectUpdate', {
        itemId: isEdit ? it.itemId : '',
        projectId: ctx.project.ProjectID,
        itemType,
        title: fd.get('title'),
        urlOrNote: fd.get('urlOrNote'),
        shareConfirmed: fd.get('shareConfirmed') === 'on',
        taskStatus: fd.get('taskStatus') || 'Planned',
        dueDate: fd.get('dueDate') || '',
        assignedUserIds: getCheckedValues(e.target, 'assignedUsers'),
        creditRoles: getCheckedValues(e.target, 'itemCredits')
      });
      closeModal();
      showToast(res.message, 'success');
      await openProjectWorkspace(ctx.project.ProjectID, true);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

async function deleteProjectUpdateAction(itemId) {
  if (!confirm('Delete this item from the project workspace?')) return;
  try {
    await apiCall('deleteProjectUpdate', { itemId });
    showToast('Item deleted.', 'success');
    await openProjectWorkspace(STATE.activeProjectDetail.project.ProjectID, true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* --- PROPOSALS (ALIGNED WITH TRGARS PARTS B–E + BERA ETHICS), DELETE & EXPORT --- */
function editProposalById(proposalId) {
  const ctx = STATE.activeProjectDetail;
  if (!ctx) return;
  const pr = (ctx.proposals || []).find(x => x.proposalId === proposalId);
  if (pr) openProposalModal(pr);
}

function openProposalModal(existingProp = null) {
  const ctx = STATE.activeProjectDetail;
  if (!ctx) return;
  const isEdit = Boolean(existingProp);
  const pr = existingProp || {};
  const draftKey = STORAGE_KEYS.DRAFT_PREFIX + 'PROP_' + ctx.project.ProjectID + '_' + (pr.proposalId || 'NEW');
  const savedDraft = !isEdit ? safeReadJson(localStorage.getItem(draftKey)) : null;

  openModal(isEdit ? `Edit Proposal (Round ${pr.roundNumber})` : 'Draft New Proposal Round (TRGARS-Aligned)', `
    <form id="formSaveProposal" class="form-grid">
      <div class="alert-banner alert-amber" style="margin-bottom:4px;">
        <strong>Aligned with funding.tereconet.com (Parts B–E):</strong> Fields below mirror the TESS Research Grant structure so you can export your screened proposal directly when ready. Formal grant applications undergo an independent double-blind review.
      </div>

      <div class="form-group">
        <label class="form-label">Part B1. Proposal Title *</label>
        <input type="text" name="title" class="form-input" required value="${esc(pr.title || (savedDraft && savedDraft.title) || ctx.project.Title)}" />
      </div>

      <div class="form-group">
        <label class="form-label">Part B2. Background &amp; Justification of Significance *</label>
        <textarea name="rationale" class="form-textarea" required>${esc(pr.rationale || (savedDraft && savedDraft.rationale) || '')}</textarea>
      </div>

      <div class="form-group">
        <label class="form-label">Part B3. Research Questions *</label>
        <textarea name="researchQuestions" class="form-textarea" style="min-height:75px;" required>${esc(pr.researchQuestions || (savedDraft && savedDraft.researchQuestions) || '')}</textarea>
      </div>

      <div class="form-group">
        <label class="form-label">Part B4. Research Design &amp; Methodological Rigour *</label>
        <textarea name="methodology" class="form-textarea" required>${esc(pr.methodology || (savedDraft && savedDraft.methodology) || '')}</textarea>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Part C. Expected Scholarly &amp; Practical Outputs</label>
          <textarea name="expectedOutputs" class="form-textarea" style="min-height:75px;">${esc(pr.expectedOutputs || (savedDraft && savedDraft.expectedOutputs) || '')}</textarea>
        </div>
        <div class="form-group">
          <label class="form-label">Part D. Timeline &amp; Seed Budget Note (Up to 2,000,000 VND)</label>
          <textarea name="timelineBudgetNote" class="form-textarea" style="min-height:75px;">${esc(pr.timelineBudgetNote || (savedDraft && savedDraft.timelineBudgetNote) || '')}</textarea>
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">Part E. BERA Ethical Guidelines Compliance Note</label>
        <textarea name="beraEthicsNote" class="form-textarea" style="min-height:68px;" placeholder="Summarize participant informed consent, voluntary withdrawal, anonymization, and secure Drive data handling per BERA Ethical Guidelines…">${esc(pr.beraEthicsNote || (savedDraft && savedDraft.beraEthicsNote) || '')}</textarea>
      </div>

      <div class="form-group">
        <label class="form-label">Optional Supplementary Google Drive / Docs Link (Full Draft, Instruments, Appendices)</label>
        <div style="display:flex;gap:8px;">
          <input type="url" name="suppDriveLink" id="inpPropSuppUrl" class="form-input" style="flex:1;" value="${esc(pr.suppDriveLink || '')}" placeholder="https://docs.google.com/document/d/..." />
          <button type="button" class="btn btn-outline btn-sm" onclick="testUrlInput('inpPropSuppUrl')">Test Link ↗</button>
        </div>
        <label class="share-guard-box mt-8">
          <input type="checkbox" name="shareConfirmed" ${pr.shareConfirmed ? 'checked' : ''} />
          <span><strong>Sharing Reminder:</strong> If a Google Drive/Docs link is attached above, I confirm link sharing is enabled so cross-domain peer reviewers can open it.</span>
        </label>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Peer-Review Call Mode</label>
          <select name="reviewCallStatus" class="form-select">
            <option value="Draft" ${pr.reviewCallStatus === 'Draft' ? 'selected' : ''}>Draft (Private to Project Team)</option>
            <option value="OpenCall" ${(!isEdit || pr.reviewCallStatus === 'OpenCall') ? 'selected' : ''}>Open Call (Listed on Cross-Domain Review Board)</option>
            <option value="InviteOnly" ${pr.reviewCallStatus === 'InviteOnly' ? 'selected' : ''}>Direct Invite Only</option>
            <option value="Closed" ${pr.reviewCallStatus === 'Closed' ? 'selected' : ''}>Closed (Review Round Complete)</option>
          </select>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label">Max Reviewers</label>
            <input type="number" name="maxReviewers" class="form-input" min="1" max="10" value="${esc(pr.maxReviewers || 2)}" />
          </div>
          <div class="form-group">
            <label class="form-label">Target Deadline</label>
            <input type="text" name="reviewDeadline" class="form-input" value="${esc(pr.reviewDeadline || '')}" placeholder="dd/mm/yyyy" />
          </div>
        </div>
      </div>

      <div class="modal-footer-btns">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-navy">${isEdit ? 'Update Proposal' : 'Save Proposal Round'}</button>
      </div>
    </form>
  `, true);

  const formEl = el('formSaveProposal');
  if (!isEdit) {
    formEl.addEventListener('input', () => {
      const fd = new FormData(formEl);
      localStorage.setItem(draftKey, JSON.stringify({
        title: fd.get('title'),
        rationale: fd.get('rationale'),
        researchQuestions: fd.get('researchQuestions'),
        methodology: fd.get('methodology'),
        timelineBudgetNote: fd.get('timelineBudgetNote'),
        expectedOutputs: fd.get('expectedOutputs'),
        beraEthicsNote: fd.get('beraEthicsNote')
      }));
    });
  }

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(formEl);
    try {
      const res = await apiCall('saveProposal', {
        proposalId: isEdit ? pr.proposalId : '',
        projectId: ctx.project.ProjectID,
        title: fd.get('title'),
        rationale: fd.get('rationale'),
        researchQuestions: fd.get('researchQuestions'),
        methodology: fd.get('methodology'),
        timelineBudgetNote: fd.get('timelineBudgetNote'),
        expectedOutputs: fd.get('expectedOutputs'),
        beraEthicsNote: fd.get('beraEthicsNote'),
        suppDriveLink: fd.get('suppDriveLink'),
        shareConfirmed: fd.get('shareConfirmed') === 'on',
        reviewCallStatus: fd.get('reviewCallStatus'),
        maxReviewers: Number(fd.get('maxReviewers') || 2),
        reviewDeadline: fd.get('reviewDeadline')
      });
      localStorage.removeItem(draftKey);
      closeModal();
      showToast(res.message, 'success');
      await openProjectWorkspace(ctx.project.ProjectID, true);
      loadOpenReviewBoard(false);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

async function deleteProposalAction(proposalId, roundNumber) {
  if (!confirm(`Delete Proposal Round ${roundNumber}?`)) return;
  try {
    const res = await apiCall('deleteProposal', { proposalId });
    showToast(res.message, 'success');
    if (STATE.activeProjectDetail) {
      await openProjectWorkspace(STATE.activeProjectDetail.project.ProjectID, true);
    }
    loadOpenReviewBoard(false);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function openGrantExportModal(proposalId = '') {
  const ctx = STATE.activeProjectDetail;
  if (!ctx) return;
  try {
    const res = await apiCall('exportGrantPackage', {
      projectId: ctx.project.ProjectID,
      proposalId
    });
    openModal('Grant-Ready Application Summary (funding.tereconet.com)', `
      <div class="callout-note">
        Formatted directly to match <strong>Parts A–E</strong> on <a href="${esc(res.fundingPortalUrl)}" target="_blank" rel="noopener"><strong>funding.tereconet.com</strong></a> (Investigators &amp; CRediT, Proposal, Outputs, Timeline/Seed Budget, and BERA Ethics).
      </div>
      <pre class="export-pre-box" id="grantExportTextBox">${esc(res.formattedText)}</pre>
      <div class="modal-footer-btns">
        <a href="${esc(res.fundingPortalUrl)}" target="_blank" rel="noopener" class="btn btn-outline">Open funding.tereconet.com ↗</a>
        <button type="button" class="btn btn-navy" id="btnCopyGrantText">Copy All to Clipboard</button>
      </div>
    `, true);

    el('btnCopyGrantText').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(res.formattedText);
        showToast('Copied Grant-Ready Package to clipboard!', 'success');
      } catch (e) {
        showToast('Select the text box and press Ctrl+C to copy.', 'info');
      }
    });
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ==========================================================================
 * CROSS-DOMAIN OPEN PEER REVIEW, DOMAIN CONSOLE & GLOBAL ADMIN CONSOLE
 * ========================================================================== */
function openDirectReviewerModal(proposalId) {
  const ctx = STATE.activeProjectDetail;
  if (!ctx) return;
  const isAdminOrGL = ctx.permissions.isAdminOrGroupLeader;

  const ownIds = new Set((ctx.roster || []).filter(r => r.status !== 'Inactive').map(r => r.userId));
  const candidates = (STATE.publicResearchers || []).filter(r => !ownIds.has(r.userId));

  openModal('Invite / Assign Direct Peer Reviewer', `
    <form id="formDirectReviewer" class="form-grid">
      <div class="form-group">
        <label class="form-label">Option A: Select Colleague from TERECONET Directory</label>
        <select name="reviewerUserId" class="form-select">
          <option value="">— Or enter external Google email below —</option>
          ${candidates.map(c => `<option value="${esc(c.userId)}">${esc(c.displayName)}${c.affiliation ? ' (' + esc(c.affiliation) + ')' : ''}</option>`).join('')}
        </select>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Option B: Reviewer Google Email (if not selected above)</label>
          <input type="email" name="invitedEmail" class="form-input" placeholder="colleague@gmail.com" />
        </div>
        <div class="form-group">
          <label class="form-label">Reviewer Name (for external guest)</label>
          <input type="text" name="reviewerName" class="form-input" placeholder="e.g., Assoc. Prof. Tran B" />
        </div>
      </div>

      ${isAdminOrGL ? `
        <label class="credit-check-item" style="font-weight:600;">
          <input type="checkbox" name="sendEmail" checked />
          <span>Dispatch email invitation from tereconet.management@gmail.com immediately</span>
        </label>
      ` : `
        <div class="callout-note">
          <strong>Email Governance Note:</strong> Assigning a reviewer as Project Leader places the proposal directly in their in-app Workspace. Ask your Group Leader if you also want an outbound email dispatched from <code>tereconet.management@gmail.com</code>.
        </div>
      `}

      <div class="modal-footer-btns">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-navy">Assign Direct Reviewer</button>
      </div>
    </form>
  `);

  el('formDirectReviewer').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await apiCall('assignDirectReviewer', {
        proposalId,
        reviewerUserId: fd.get('reviewerUserId'),
        invitedEmail: fd.get('invitedEmail'),
        reviewerName: fd.get('reviewerName'),
        sendEmail: isAdminOrGL && (fd.get('sendEmail') === 'on')
      });
      closeModal();
      showToast(res.message, 'success');
      await openProjectWorkspace(ctx.project.ProjectID, true);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

function openBroadcastCallEmailModal(proposalId) {
  openModal('Broadcast Cross-Domain Open Peer-Review Call', `
    <form id="formBroadcastCall" class="form-grid">
      <div class="callout-note">
        Dispatches a single batched BCC email from <code>tereconet.management@gmail.com</code> announcing this proposal on the Cross-Domain Open Peer-Review Board (excluding members of the submitting project).
      </div>
      <div class="form-group">
        <label class="form-label">Recipient Scope</label>
        <select name="recipientScope" class="form-select">
          <option value="all_active_members">All Active Researchers across TERECONET Research Domains</option>
          <option value="leaders_only">Group Leaders &amp; Project Leaders Only (Quota-Saver Mode)</option>
        </select>
      </div>
      <div class="modal-footer-btns">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-navy">✉ Dispatch Broadcast Email</button>
      </div>
    </form>
  `);

  el('formBroadcastCall').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await apiCall('broadcastReviewCallEmail', {
        proposalId,
        recipientScope: fd.get('recipientScope')
      });
      closeModal();
      showToast(res.message, 'success');
      if (STATE.activeProjectDetail) {
        await openProjectWorkspace(STATE.activeProjectDetail.project.ProjectID, true);
      }
      await loadAuthenticatedWorkspace(true);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

async function loadOpenReviewBoard(showFeedback = false) {
  if (!STATE.user) return;
  try {
    const res = await apiCall('listOpenReviewBoard', {});
    STATE.openReviewCalls = res.calls || [];

    const openCount = STATE.openReviewCalls.filter(c => c.slotsRemaining > 0 && !c.isOwnProject).length;
    const badge = el('badgeOpenCalls');
    badge.textContent = String(openCount);
    badge.classList.toggle('hidden', openCount === 0);

    renderOpenReviewBoard();
    if (showFeedback) showToast('Open Peer-Review Board updated.', 'success');
  } catch (err) {
    if (showFeedback) showToast(err.message, 'error');
  }
}

function renderOpenReviewBoard() {
  const calls = STATE.openReviewCalls || [];
  if (calls.length === 0) {
    el('openReviewBoardList').innerHTML = `<div class="empty-state">There are currently no open peer-review calls posted across TERECONET domains.</div>`;
    return;
  }

  el('openReviewBoardList').innerHTML = calls.map(c => `
    <div class="card">
      <div class="subcard-top">
        <div>
          <div class="badge-row">
            <span class="mono-badge">${esc(c.projectCode)} • Round ${esc(c.roundNumber)}</span>
            <span class="mono-tag">${esc(c.groupName)}</span>
            <span class="status-pill ${c.slotsRemaining > 0 ? 'status-pill-green' : 'status-pill-slate'}">
              ${c.slotsRemaining} of ${c.maxReviewers} Review Slots Open
            </span>
            ${c.reviewDeadline ? `<span class="mono-tag">Deadline: ${esc(c.reviewDeadline)}</span>` : ''}
          </div>
          <h3 class="section-title mt-8">${esc(c.title)}</h3>
          <div class="text-xs text-muted mt-8"><strong>Project Leader(s):</strong> ${esc((c.projectLeaders || []).join(', ') || '—')}</div>
        </div>
        <div class="toolbar-controls">
          <button type="button" class="btn btn-outline btn-sm" onclick="openProposalReviewModal('${escJs(c.proposalId)}')">
            Read Proposal
          </button>
          ${c.alreadyAssigned ? `
            <button type="button" class="btn btn-navy btn-sm" onclick="openProposalReviewModal('${escJs(c.proposalId)}')">
              Write / Edit My Review
            </button>
          ` : c.isOwnProject ? `
            <span class="mono-tag">Own Project (COI Wall)</span>
          ` : c.canClaim ? `
            <button type="button" class="btn btn-navy btn-sm" onclick="claimReviewSlotAction('${escJs(c.proposalId)}')">
              Claim Review Slot
            </button>
          ` : ''}
        </div>
      </div>
      <p class="text-sm mt-12" style="color:#334155;">${esc(c.rationalePreview)}</p>
    </div>
  `).join('');
}

async function claimReviewSlotAction(proposalId) {
  try {
    const res = await apiCall('claimReviewSlot', { proposalId });
    showToast(res.message, 'success');
    await loadOpenReviewBoard(false);
    await loadAuthenticatedWorkspace(true);
    openProposalReviewModal(proposalId);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function releaseReviewSlotAction(reviewId, refreshProject = false) {
  if (!confirm('Remove or release this peer-review record?')) return;
  try {
    await apiCall('releaseReviewSlot', { reviewId });
    showToast('Review record removed.', 'success');
    await loadAuthenticatedWorkspace(true);
    await loadOpenReviewBoard(false);
    if (refreshProject && STATE.activeProjectDetail) {
      await openProjectWorkspace(STATE.activeProjectDetail.project.ProjectID, true);
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function openProposalReviewModal(proposalId) {
  try {
    const res = await apiCall('getProposalReviewDetail', { proposalId });
    const pr = res.proposal;
    const myRev = res.myReview;
    const draftKey = myRev ? (STORAGE_KEYS.DRAFT_PREFIX + 'REV_' + myRev.ReviewID) : '';
    const savedDraft = (myRev && myRev.Status !== 'Submitted') ? safeReadJson(localStorage.getItem(draftKey)) : null;

    let reviewFormHtml = '';
    if (myRev) {
      reviewFormHtml = `
        <div style="margin-top:22px;padding-top:18px;border-top:2px solid #0B2545;">
          <div class="eyebrow">Named Collegial Peer Review (Displayed as ${esc(STATE.user.displayName)})</div>
          <h4 style="margin:4px 0 12px;color:#0B2545;">${myRev.Status === 'Submitted' ? 'Update Your Submitted Review' : 'Submit Your Developmental Review'}</h4>
          <form id="formSubmitReview" class="form-grid">
            <div class="form-group">
              <label class="form-label">1. Key Strengths &amp; Scholarly Value *</label>
              <textarea name="strengths" class="form-textarea" required>${esc(myRev.Strengths || (savedDraft && savedDraft.strengths) || '')}</textarea>
            </div>
            <div class="form-group">
              <label class="form-label">2. Conceptual, Literature, or Methodological Gaps</label>
              <textarea name="gaps" class="form-textarea">${esc(myRev.Gaps || (savedDraft && savedDraft.gaps) || '')}</textarea>
            </div>
            <div class="form-group">
              <label class="form-label">3. Actionable Suggestions Before Grant Submission *</label>
              <textarea name="suggestions" class="form-textarea" required>${esc(myRev.Suggestions || (savedDraft && savedDraft.suggestions) || '')}</textarea>
            </div>
            <div class="form-row-2">
              <div class="form-group">
                <label class="form-label">Readiness Signal (Advisory for Project Leader)</label>
                <select name="readinessSignal" class="form-select">
                  ${[
                    'Ready for Grant Submission',
                    'Ready for Grant Submission with Minor Refinements',
                    'Substantive Revision Recommended Before Grant Application'
                  ].map(sig => `<option value="${esc(sig)}" ${myRev.ReadinessSignal === sig ? 'selected' : ''}>${esc(sig)}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Optional Annotated Google Doc Link</label>
                <input type="url" name="annotatedDriveLink" class="form-input" value="${esc(myRev.AnnotatedDriveLink || '')}" placeholder="https://docs.google.com/..." />
              </div>
            </div>
            <label class="share-guard-box">
              <input type="checkbox" name="shareConfirmed" ${myRev.AnnotatedDriveLink ? 'checked' : ''} />
              <span>If attaching an annotated Google Drive/Docs link above, I confirm sharing permissions are enabled for the project team.</span>
            </label>
            <div class="modal-footer-btns">
              <button type="button" class="btn btn-ghost" onclick="closeModal()">Close</button>
              <button type="submit" class="btn btn-navy">Save Named Collegial Review</button>
            </div>
          </form>
        </div>
      `;
    }

    const otherReviewsHtml = res.canSeeOtherReviews
      ? `<div style="margin-top:20px;padding-top:16px;border-top:1px solid #CBD5E1;">
          <div class="eyebrow">Submitted Collegial Reviews (${(res.submittedReviews || []).length})</div>
          ${(res.submittedReviews || []).length === 0
            ? '<div class="text-sm text-muted mt-8">No completed reviews submitted yet.</div>'
            : res.submittedReviews.map(rv => `
              <div class="subcard mt-8">
                <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">
                  <strong>${esc(rv.reviewerName)}${rv.reviewerAffiliation ? ' (' + esc(rv.reviewerAffiliation) + ')' : ''}</strong>
                  <span class="mono-tag">${esc(rv.readinessSignal)} • ${esc(rv.submittedAt)}</span>
                </div>
                <div class="text-sm mt-8 pre-line"><strong>Strengths:</strong>\n${esc(rv.strengths)}</div>
                ${rv.gaps ? `<div class="text-sm mt-8 pre-line"><strong>Gaps:</strong>\n${esc(rv.gaps)}</div>` : ''}
                <div class="text-sm mt-8 pre-line"><strong>Suggestions:</strong>\n${esc(rv.suggestions)}</div>
                ${rv.annotatedDriveLink ? `<div class="mt-8"><a href="${esc(rv.annotatedDriveLink)}" target="_blank" rel="noopener">Annotated Document ↗</a></div>` : ''}
              </div>
            `).join('')}
        </div>`
      : `<div class="callout-note mt-12">Fellow reviewers' comments become visible right after you submit your independent review.</div>`;

    openModal(`${res.projectCode} • Proposal Round ${pr.RoundNumber}`, `
      <div>
        <div class="badge-row">
          <span class="mono-badge">${esc(res.groupName)}</span>
          <span class="mono-tag">Status: ${esc(pr.ReviewCallStatus)}</span>
          ${pr.ReviewDeadline ? `<span class="mono-tag">Deadline: ${esc(pr.ReviewDeadline)}</span>` : ''}
        </div>
        <h2 style="margin:8px 0 14px;color:#0B2545;font-size:20px;">${esc(pr.Title)}</h2>

        <div class="subcard stack-list-sm" style="background:#F8FAFC;">
          <div><strong>1. Background &amp; Rationale</strong><div class="text-sm pre-line mt-8">${esc(pr.Rationale || '—')}</div></div>
          <hr style="border:none;border-top:1px solid #E2E8F0;width:100%;" />
          <div><strong>2. Research Questions</strong><div class="text-sm pre-line mt-8">${esc(pr.ResearchQuestions || '—')}</div></div>
          <hr style="border:none;border-top:1px solid #E2E8F0;width:100%;" />
          <div><strong>3. Research Design &amp; Methodology</strong><div class="text-sm pre-line mt-8">${esc(pr.Methodology || '—')}</div></div>
          ${pr.ExpectedOutputs ? `<hr style="border:none;border-top:1px solid #E2E8F0;width:100%;" /><div><strong>4. Expected Scholarly Outputs</strong><div class="text-sm pre-line mt-8">${esc(pr.ExpectedOutputs)}</div></div>` : ''}
          ${pr.TimelineBudgetNote ? `<hr style="border:none;border-top:1px solid #E2E8F0;width:100%;" /><div><strong>5. Timeline &amp; Seed Budget Note</strong><div class="text-sm pre-line mt-8">${esc(pr.TimelineBudgetNote)}</div></div>` : ''}
          ${pr.BERAEthicsNote ? `<hr style="border:none;border-top:1px solid #E2E8F0;width:100%;" /><div><strong>6. BERA Ethical Guidelines Compliance</strong><div class="text-sm pre-line mt-8">${esc(pr.BERAEthicsNote)}</div></div>` : ''}
          ${pr.SuppDriveLink ? `<div class="mt-8"><a href="${esc(pr.SuppDriveLink)}" target="_blank" rel="noopener" class="btn btn-outline btn-sm">Open Supplementary Google Drive File ↗</a></div>` : ''}
        </div>

        ${reviewFormHtml}
        ${otherReviewsHtml}
      </div>
    `, true);

    if (myRev) {
      const formRev = el('formSubmitReview');
      formRev.addEventListener('input', () => {
        const fd = new FormData(formRev);
        localStorage.setItem(draftKey, JSON.stringify({
          strengths: fd.get('strengths'),
          gaps: fd.get('gaps'),
          suggestions: fd.get('suggestions')
        }));
      });

      formRev.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(formRev);
        try {
          const saveRes = await apiCall('saveReview', {
            reviewId: myRev.ReviewID,
            strengths: fd.get('strengths'),
            gaps: fd.get('gaps'),
            suggestions: fd.get('suggestions'),
            readinessSignal: fd.get('readinessSignal'),
            annotatedDriveLink: fd.get('annotatedDriveLink'),
            shareConfirmed: fd.get('shareConfirmed') === 'on'
          });
          localStorage.removeItem(draftKey);
          closeModal();
          showToast(saveRes.message, 'success');
          await loadAuthenticatedWorkspace(true);
          if (STATE.currentView === 'projectDetail' && STATE.activeProjectDetail) {
            await openProjectWorkspace(STATE.activeProjectDetail.project.ProjectID, true);
          }
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ==========================================================================
 * VIEW 8: DOMAIN CONSOLE (APPROVAL QUEUE + STALLED RADAR + BULK + REMOVAL)
 * ========================================================================== */
function jumpToDomainConsole(groupId) {
  switchView('domainAdmin');
  setTimeout(() => {
    if (el('selectManagedDomain')) {
      el('selectManagedDomain').value = groupId;
      loadManagedDomainDetail(groupId);
    }
  }, 60);
}

async function initDomainAdminConsole() {
  const groups = STATE.manageableGroups || [];
  const sel = el('selectManagedDomain');
  if (groups.length === 0) {
    sel.innerHTML = '<option value="">No Managed Domains</option>';
    return;
  }
  const currentVal = sel.value;
  sel.innerHTML = groups.map(g => `<option value="${esc(g.GroupID)}">${esc(g.GroupCode)} — ${esc(g.GroupName)}</option>`).join('');
  const targetId = groups.some(g => g.GroupID === currentVal) ? currentVal : groups[0].GroupID;
  sel.value = targetId;
  await loadManagedDomainDetail(targetId);
}

async function loadManagedDomainDetail(groupId) {
  if (!groupId) return;
  try {
    const res = await apiCall('getGroupDetail', { groupId });
    STATE.activeManagedDomainDetail = res;
    renderDomainAdminConsole(res);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderDomainAdminConsole(detail) {
  // 1. Pending Membership Requests Queue
  const reqs = detail.pendingRequests || [];
  el('domainPendingReqCountBadge').textContent = String(reqs.length);
  if (reqs.length === 0) {
    el('domainPendingRequestsList').innerHTML = `<div class="empty-state" style="padding:16px;">No pending membership requests for ${esc(detail.group.GroupCode)}.</div>`;
  } else {
    el('domainPendingRequestsList').innerHTML = reqs.map(rq => `
      <div class="subcard" style="background:#FFFFFF;">
        <div class="subcard-top">
          <div style="flex:1;">
            <div class="badge-row">
              <span class="status-pill status-pill-amber">Pending Approval</span>
              <span class="mono-tag">Requested: ${esc(rq.invitedAt)}</span>
            </div>
            <h3 class="subcard-title">${esc(rq.displayName)}</h3>
            <div class="text-xs text-muted">
              ${esc(rq.email)}${rq.affiliation ? ' • ' + esc(rq.affiliation) : ''}${rq.orcid ? ' • ORCID: ' + esc(rq.orcid) : ''}
            </div>
            ${rq.researchInterests ? `<div class="mt-8">${rq.researchInterests.split(/[;,]/).map(s => s.trim()).filter(Boolean).map(k => `<span class="credit-chip">${esc(k)}</span>`).join('')}</div>` : ''}
            ${rq.requestNote ? `<div class="request-note-quote"><strong>Applicant Note:</strong> ${esc(rq.requestNote)}</div>` : ''}
          </div>
          <div class="toolbar-controls">
            <button type="button" class="btn btn-green btn-sm" onclick="reviewDomainRequestAction('${escJs(rq.groupMemberId)}', true)">
              ✓ Approve &amp; Email
            </button>
            <button type="button" class="btn btn-danger btn-sm" onclick="reviewDomainRequestAction('${escJs(rq.groupMemberId)}', false)">
              Decline
            </button>
          </div>
        </div>
      </div>
    `).join('');
  }

  // 2. Domain Projects & Stalled-Subgroup Activity Radar
  const projs = detail.projects || [];
  if (projs.length === 0) {
    el('domainAdminProjectsList').innerHTML = `<div class="empty-state">No topic projects created under this Research Domain yet.</div>`;
  } else {
    el('domainAdminProjectsList').innerHTML = projs.map(p => `
      <div class="subcard ${p.isStalled ? 'subcard-stalled' : ''}">
        <div class="subcard-top">
          <div>
            <div class="badge-row">
              <span class="mono-badge">${esc(p.ProjectCode)}</span>
              ${renderStagePill(p.Stage)}
              ${p.isStalled
                ? `<span class="status-pill status-pill-amber">⚠ Idle ${p.daysIdle}d (Last: ${esc(p.lastActivityAt)})</span>`
                : `<span class="mono-tag">Last Activity: ${esc(p.lastActivityAt)}</span>`}
            </div>
            <h3 class="subcard-title">${esc(p.Title)}</h3>
            <div class="text-xs text-muted">
              <strong>Leader(s):</strong> ${esc((p.leaders || []).join(', ') || 'Unassigned')} •
              <strong>Active Team:</strong> ${p.activeMemberCount || 0} •
              <strong>Updates/Links:</strong> ${p.updateCount || 0} •
              <strong>Proposals:</strong> ${p.proposalCount || 0}
            </div>
          </div>
          <div class="toolbar-controls">
            <button type="button" class="btn btn-navy btn-xs" onclick="openProjectWorkspace('${escJs(p.ProjectID)}')">Open →</button>
            <button type="button" class="btn btn-outline btn-xs" onclick="editDomainProjectById('${escJs(p.ProjectID)}')">Edit</button>
            <button type="button" class="btn btn-outline btn-xs" onclick="sendProjectCheckInModal('${escJs(p.ProjectID)}', '${escJs(p.ProjectCode)}')">✉ Check-In</button>
            <button type="button" class="btn btn-danger btn-xs" onclick="confirmDeleteProjectAction('${escJs(p.ProjectID)}', '${escJs(p.ProjectCode)}', false)">Delete</button>
          </div>
        </div>
      </div>
    `).join('');
  }

  // 3. Domain Roster Table
  const mems = detail.members || [];
  if (mems.length === 0) {
    el('domainAdminRosterTable').innerHTML = `<div class="empty-state">No members invited or assigned to this Research Domain yet.</div>`;
  } else {
    el('domainAdminRosterTable').innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Researcher</th>
            <th>Email</th>
            <th>Domain Role</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${mems.map(m => `
            <tr>
              <td>
                <div style="font-weight:700;color:#0B2545;">${esc(m.displayName)}</div>
                <div class="text-xs text-muted">${esc(m.affiliation)}</div>
              </td>
              <td class="text-xs">${esc(m.email)}</td>
              <td>
                <select class="form-select form-select-sm" onchange="changeGroupMemberRole('${escJs(m.groupMemberId)}', this.value)">
                  <option value="Member" ${m.groupRole === 'Member' ? 'selected' : ''}>Member</option>
                  <option value="GroupLeader" ${m.groupRole === 'GroupLeader' ? 'selected' : ''}>Group Leader</option>
                </select>
              </td>
              <td>
                <span class="status-pill ${m.inviteStatus === 'Active' ? 'status-pill-green' : (m.inviteStatus === 'PendingConsent' ? 'status-pill-amber' : 'status-pill-slate')}">
                  ${esc(m.inviteStatus)}
                </span>
              </td>
              <td>
                <button type="button" class="btn btn-danger btn-xs" onclick="removeGroupMemberAction('${escJs(m.groupMemberId)}', '${escJs(m.displayName)}')">Remove</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }
}

async function reviewDomainRequestAction(groupMemberId, approve) {
  if (!approve && !confirm('Decline this Domain membership request?')) return;
  try {
    const res = await apiCall('reviewDomainRequest', {
      groupMemberId,
      approve,
      sendEmail: approve
    });
    showToast(res.message, 'success');
    if (STATE.activeManagedDomainDetail) {
      await loadManagedDomainDetail(STATE.activeManagedDomainDetail.group.GroupID);
    }
    await loadAuthenticatedWorkspace(true);
    await loadPublicBootstrap(true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function sendProjectCheckInModal(projectId, projectCode) {
  openModal(`Send Subgroup Progress Check-In (${projectCode})`, `
    <form id="formCheckInEmail" class="form-grid">
      <div class="callout-note">
        Sends a supportive check-in email from <code>tereconet.management@gmail.com</code> to the active Project Leader(s) of <strong>${esc(projectCode)}</strong> inviting them to log recent meeting decisions, CRediT milestones, or proposal drafts.
      </div>
      <div class="form-group">
        <label class="form-label">Optional Personal Note from Group Leader</label>
        <textarea name="note" class="form-textarea" placeholder="e.g., Dear colleagues, let us know if your subgroup needs expert screening feedback before submitting to funding.tereconet.com…"></textarea>
      </div>
      <div class="modal-footer-btns">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-navy">✉ Send Check-In Email</button>
      </div>
    </form>
  `);

  el('formCheckInEmail').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await apiCall('sendProjectCheckInEmail', {
        projectId,
        note: fd.get('note')
      });
      closeModal();
      showToast(res.message, 'success');
      await loadAuthenticatedWorkspace(true);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

function editDomainProjectById(projectId) {
  if (!STATE.activeManagedDomainDetail) return;
  const p = (STATE.activeManagedDomainDetail.projects || []).find(x => x.ProjectID === projectId);
  if (p) openProjectModal(p, p.GroupID);
}

function openInviteDomainMemberModal(groupObj) {
  const isAdmin = STATE.permissions.isGlobalAdmin;
  const dir = STATE.leaderUserDirectory || [];

  openModal(`Invite / Draw Researcher to ${groupObj.GroupName}`, `
    <form id="formInviteGroupMember" class="form-grid">
      <div class="form-group">
        <label class="form-label">Option A: Select Registered Portal User</label>
        <select name="userId" class="form-select">
          <option value="">— Or enter Google email address below —</option>
          ${dir.map(u => `<option value="${esc(u.userId)}">${esc(u.displayName)} (${esc(u.email)})${u.affiliation ? ' — ' + esc(u.affiliation) : ''}</option>`).join('')}
        </select>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Option B: Invite by Google Email (even before first sign-in)</label>
          <input type="email" name="email" class="form-input" placeholder="researcher@gmail.com" />
        </div>
        <div class="form-group">
          <label class="form-label">Domain Role</label>
          <select name="groupRole" class="form-select">
            <option value="Member">Member</option>
            <option value="GroupLeader">Group Leader</option>
          </select>
        </div>
      </div>

      ${isAdmin ? `
        <label class="credit-check-item" style="font-weight:600;">
          <input type="checkbox" name="directAssign" />
          <span>Global Admin Override: Directly allocate as Active without waiting for "Agree" click</span>
        </label>
      ` : `
        <div class="callout-note">
          Invited researchers will see an invitation banner upon signing in and must click <strong>Agree</strong> before being invited into subgroups.
        </div>
      `}

      <label class="credit-check-item" style="font-weight:600;">
        <input type="checkbox" name="sendEmail" checked />
        <span>Send invitation email from tereconet.management@gmail.com</span>
      </label>

      <div class="modal-footer-btns">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-navy">Send Invitation / Allocate</button>
      </div>
    </form>
  `);

  el('formInviteGroupMember').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await apiCall('inviteOrAssignGroupMember', {
        groupId: groupObj.GroupID,
        userId: fd.get('userId'),
        email: fd.get('email'),
        groupRole: fd.get('groupRole'),
        directAssign: isAdmin && (fd.get('directAssign') === 'on'),
        sendEmail: fd.get('sendEmail') === 'on'
      });
      closeModal();
      showToast(res.message, 'success');
      await loadManagedDomainDetail(groupObj.GroupID);
      await loadAuthenticatedWorkspace(true);
      await loadPublicBootstrap(true);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

function openBulkInviteDomainModal(groupObj) {
  const isAdmin = STATE.permissions.isGlobalAdmin;
  openModal(`Bulk Cohort Onboarding — ${groupObj.GroupName}`, `
    <form id="formBulkInviteDomain" class="form-grid">
      <div class="callout-note">
        Paste one researcher per line as <code>email@gmail.com</code> or <code>email@gmail.com, Display Name</code>. If email dispatch is ticked below, all recipients are notified in a single batched BCC email to protect daily Gmail quota.
      </div>
      <div class="form-group">
        <label class="form-label">Researcher Email List *</label>
        <textarea name="rawLines" class="form-textarea" style="min-height:160px;font-family:var(--font-mono);font-size:13px;" required placeholder="nguyen.a@gmail.com, TS. Nguyễn Văn A&#10;tran.b@edu.vn, ThS. Trần Thị B"></textarea>
      </div>
      ${isAdmin ? `
        <label class="credit-check-item" style="font-weight:600;">
          <input type="checkbox" name="directAssign" />
          <span>Global Admin Override: Directly allocate all as Active immediately</span>
        </label>
      ` : ''}
      <label class="credit-check-item" style="font-weight:600;">
        <input type="checkbox" name="sendEmail" />
        <span>Dispatch batched BCC invitation email from tereconet.management@gmail.com</span>
      </label>
      <div class="modal-footer-btns">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-navy">Process Bulk List</button>
      </div>
    </form>
  `);

  el('formBulkInviteDomain').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await apiCall('bulkInviteGroupMembers', {
        groupId: groupObj.GroupID,
        rawLines: fd.get('rawLines'),
        directAssign: isAdmin && (fd.get('directAssign') === 'on'),
        sendEmail: fd.get('sendEmail') === 'on'
      });
      closeModal();
      showToast(res.message, 'success');
      await loadManagedDomainDetail(groupObj.GroupID);
      await loadAuthenticatedWorkspace(true);
      await loadPublicBootstrap(true);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

async function changeGroupMemberRole(groupMemberId, groupRole) {
  try {
    await apiCall('updateGroupMember', { groupMemberId, groupRole });
    showToast('Domain role updated.', 'success');
    await loadPublicBootstrap(true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function removeGroupMemberAction(groupMemberId, memberName) {
  if (!confirm(`Remove ${memberName} from this Research Domain?\n\nNote: This will also remove their subgroup memberships inside this domain.`)) return;
  try {
    const res = await apiCall('removeGroupMember', { groupMemberId, cascadeProjects: true });
    showToast(res.message, 'success');
    if (STATE.activeManagedDomainDetail) {
      await loadManagedDomainDetail(STATE.activeManagedDomainDetail.group.GroupID);
    }
    await loadPublicBootstrap(true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ==========================================================================
 * VIEW 9: GLOBAL ADMIN CONSOLE (UNRESTRICTED CRUD, DELETE, BACKUP & AUDIT)
 * ========================================================================== */
function openDomainModal(existingGroup = null) {
  const isEdit = Boolean(existingGroup);
  const g = existingGroup || {};
  const isAdmin = STATE.permissions.isGlobalAdmin;

  openModal(isEdit ? `Edit Research Domain: ${g.GroupCode}` : 'Create New TERECONET Research Domain', `
    <form id="formSaveDomain" class="form-grid">
      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Short Domain Code *</label>
          <input type="text" name="groupCode" class="form-input" required value="${esc(g.GroupCode || '')}" placeholder="e.g., TERG, AIELT" />
        </div>
        ${isAdmin ? `
          <div class="form-group">
            <label class="form-label">Domain Status</label>
            <select name="status" class="form-select">
              <option value="Active" ${g.Status !== 'Archived' ? 'selected' : ''}>Active</option>
              <option value="Archived" ${g.Status === 'Archived' ? 'selected' : ''}>Archived</option>
            </select>
          </div>
        ` : ''}
      </div>

      <div class="form-group">
        <label class="form-label">Research Group / Domain Title *</label>
        <input type="text" name="groupName" class="form-input" required value="${esc(g.GroupName || '')}" placeholder="e.g., TERECONET Teacher Education Research Group" />
      </div>

      <div class="form-group">
        <label class="form-label">Public Description</label>
        <textarea name="description" class="form-textarea">${esc(g.Description || '')}</textarea>
      </div>

      <div class="modal-footer-btns">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-navy">${isEdit ? 'Save Domain Changes' : 'Create Research Domain'}</button>
      </div>
    </form>
  `);

  el('formSaveDomain').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await apiCall('saveGroup', {
        groupId: isEdit ? g.GroupID : '',
        groupCode: fd.get('groupCode'),
        groupName: fd.get('groupName'),
        description: fd.get('description'),
        status: fd.get('status') || 'Active'
      });
      closeModal();
      showToast(res.message, 'success');
      await loadPublicBootstrap(true);
      await loadAuthenticatedWorkspace(true);
      if (STATE.currentView === 'domainAdmin') await initDomainAdminConsole();
      if (STATE.currentView === 'globalAdmin') renderAdminDomainsTable();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

async function confirmAdminDeleteDomainAction(groupId, groupCode) {
  const typed = prompt(`GLOBAL ADMIN PERMANENT DELETION:\nType "${groupCode}" to permanently delete this Research Domain AND all of its member bindings, projects, proposals, and news:`);
  if (typed === null) return;
  if (typed.trim().toUpperCase() !== String(groupCode).toUpperCase()) {
    showToast('Domain code did not match. Deletion cancelled.', 'error');
    return;
  }
  try {
    const res = await apiCall('deleteGroup', { groupId });
    showToast(res.message, 'success');
    await loadPublicBootstrap(true);
    await loadAuthenticatedWorkspace(true);
    renderAdminDomainsTable();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function editPostById(postId, scopeHint) {
  const ov = STATE.publicOverview || {};
  const all = [...(ov.announcements || []), ...(ov.groupNews || [])];
  const found = all.find(p => p.postId === postId);
  if (found) {
    openPostModal({
      PostID: found.postId,
      Scope: found.scope || scopeHint,
      GroupID: found.groupId || '',
      CategoryTag: found.categoryTag,
      Title: found.title,
      Content: found.content,
      ExternalURL: found.externalUrl,
      IsPinned: found.isPinned,
      PublishedAt: found.publishedAt
    });
  }
}

function openPostModal(existingOrSeed = {}) {
  const isEdit = Boolean(existingOrSeed.PostID);
  const isAdmin = STATE.permissions.isGlobalAdmin;
  const scope = existingOrSeed.Scope === 'Global' && isAdmin ? 'Global' : (existingOrSeed.Scope || (isAdmin ? 'Global' : 'Group'));
  const groups = STATE.manageableGroups || [];

  openModal(isEdit ? 'Edit Front-Page Post' : (scope === 'Global' ? 'Publish Global Announcement' : 'Publish Group News Item'), `
    <form id="formSavePost" class="form-grid">
      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Post Scope</label>
          <select name="scope" id="selPostScope" class="form-select" ${!isAdmin ? 'disabled' : ''}>
            ${isAdmin ? `<option value="Global" ${scope === 'Global' ? 'selected' : ''}>Global Announcement (Front-Page Top)</option>` : ''}
            <option value="Group" ${scope === 'Group' ? 'selected' : ''}>Research Domain / Group News</option>
          </select>
        </div>
        <div class="form-group" id="grpPostDomainWrap">
          <label class="form-label">Research Domain (for Group News)</label>
          <select name="groupId" class="form-select">
            ${groups.map(g => `<option value="${esc(g.GroupID)}" ${existingOrSeed.GroupID === g.GroupID ? 'selected' : ''}>${esc(g.GroupName)}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Category Tag</label>
          <input type="text" name="categoryTag" class="form-input" value="${esc(existingOrSeed.CategoryTag || (scope === 'Global' ? 'Announcement' : 'Group News'))}" placeholder="Announcement / Publication / Milestone / Call" />
        </div>
        <div class="form-group">
          <label class="form-label">Published Date (dd/mm/yyyy)</label>
          <input type="text" name="publishedAt" class="form-input" value="${esc(existingOrSeed.PublishedAt || todayDDMMYYYYClient())}" placeholder="dd/mm/yyyy" />
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">Headline / Title *</label>
        <input type="text" name="title" class="form-input" required value="${esc(existingOrSeed.Title || '')}" />
      </div>

      <div class="form-group">
        <label class="form-label">Content / Summary *</label>
        <textarea name="content" class="form-textarea" required>${esc(existingOrSeed.Content || '')}</textarea>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Optional External Link or DOI URL</label>
          <input type="url" name="externalUrl" class="form-input" value="${esc(existingOrSeed.ExternalURL || '')}" placeholder="https://..." />
        </div>
        <div class="form-group" style="justify-content:center;">
          <label class="credit-check-item" style="margin-top:20px;font-weight:600;">
            <input type="checkbox" name="isPinned" ${existingOrSeed.IsPinned ? 'checked' : ''} />
            <span>Pin to top of feed</span>
          </label>
        </div>
      </div>

      <div class="modal-footer-btns">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-navy">${isEdit ? 'Update Post' : 'Publish to Front Page'}</button>
      </div>
    </form>
  `);

  const selScope = el('selPostScope');
  const toggleDomainField = () => {
    el('grpPostDomainWrap').style.opacity = selScope.value === 'Global' ? '0.45' : '1';
  };
  selScope.addEventListener('change', toggleDomainField);
  toggleDomainField();

  el('formSavePost').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const chosenScope = isAdmin ? selScope.value : 'Group';
    try {
      const res = await apiCall('savePost', {
        postId: isEdit ? existingOrSeed.PostID : '',
        scope: chosenScope,
        groupId: chosenScope === 'Group' ? fd.get('groupId') : '',
        categoryTag: fd.get('categoryTag'),
        publishedAt: fd.get('publishedAt'),
        title: fd.get('title'),
        content: fd.get('content'),
        externalUrl: fd.get('externalUrl'),
        isPinned: fd.get('isPinned') === 'on',
        status: 'Published'
      });
      closeModal();
      showToast(res.message, 'success');
      await loadPublicBootstrap(true);
      if (STATE.currentView === 'globalAdmin') renderAdminPostsList();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

async function confirmDeletePost(postId) {
  if (!confirm('Delete this post from the front page?')) return;
  try {
    await apiCall('deletePost', { postId });
    showToast('Post deleted.', 'success');
    await loadPublicBootstrap(true);
    if (STATE.currentView === 'globalAdmin') renderAdminPostsList();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function initGlobalAdminConsole() {
  try {
    const res = await apiCall('adminListAllUsers', {});
    STATE.adminAllUsers = res.users || [];
    renderAdminUsersTable();
    renderAdminDomainsTable();
    renderAdminPostsList();
    renderAdminSettingsForm();
    if (STATE.currentAdminTab === 'audit') loadAdminAuditLogs();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderAdminUsersTable() {
  const q = (el('adminUserSearchInput').value || '').trim().toLowerCase();
  const list = (STATE.adminAllUsers || []).filter(u => {
    if (!q) return true;
    return [u.displayName, u.googleEmail, u.affiliation, u.globalRole].join(' ').toLowerCase().includes(q);
  });

  el('adminUsersTableWrap').innerHTML = `
    <table class="data-table">
      <thead>
        <tr>
          <th>Display Name</th>
          <th>Google Email</th>
          <th>Affiliation</th>
          <th>Global Role</th>
          <th>Public Dir</th>
          <th>Status</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${list.map(u => {
          const isSelf = STATE.user && STATE.user.userId === u.userId;
          return `
            <tr>
              <td style="font-weight:700;color:#0B2545;">${esc(u.displayName)}</td>
              <td class="text-xs">${esc(u.googleEmail)}</td>
              <td>${esc(u.affiliation || '—')}</td>
              <td><span class="role-chip">${esc(u.globalRole)}</span></td>
              <td>${u.isPublicProfile ? 'Yes' : 'Hidden'}</td>
              <td><span class="status-pill ${u.accountStatus === 'Suspended' ? 'status-pill-red' : 'status-pill-green'}">${esc(u.accountStatus)}</span></td>
              <td>
                <div class="toolbar-controls">
                  <button type="button" class="btn btn-outline btn-xs" onclick="editAdminUserById('${escJs(u.userId)}')">Edit</button>
                  ${!isSelf ? `<button type="button" class="btn btn-danger btn-xs" onclick="confirmAdminDeleteUserAction('${escJs(u.userId)}', '${escJs(u.displayName)}')">Delete</button>` : ''}
                </div>
              </td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
  `;
}

function editAdminUserById(userId) {
  const u = (STATE.adminAllUsers || []).find(x => x.userId === userId);
  if (u) openAdminUserModal(u);
}

function openAdminUserModal(existingUser = null) {
  const isEdit = Boolean(existingUser);
  const u = existingUser || {};

  openModal(isEdit ? `Edit User: ${u.displayName}` : 'Pre-Register User Account', `
    <form id="formAdminUser" class="form-grid">
      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Google Email *</label>
          <input type="email" name="googleEmail" class="form-input" required value="${esc(u.googleEmail || '')}" />
        </div>
        <div class="form-group">
          <label class="form-label">Display Name *</label>
          <input type="text" name="displayName" class="form-input" required value="${esc(u.displayName || '')}" />
        </div>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Affiliation</label>
          <input type="text" name="affiliation" class="form-input" value="${esc(u.affiliation || '')}" />
        </div>
        <div class="form-group">
          <label class="form-label">Global Platform Role</label>
          <select name="globalRole" class="form-select">
            <option value="User" ${u.globalRole !== 'GlobalAdmin' ? 'selected' : ''}>Standard User</option>
            <option value="GlobalAdmin" ${u.globalRole === 'GlobalAdmin' ? 'selected' : ''}>Global Admin</option>
          </select>
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">Research Interests</label>
        <input type="text" name="researchInterests" class="form-input" value="${esc(u.researchInterests || '')}" />
      </div>

      <div class="form-group">
        <label class="form-label">Short Bio</label>
        <textarea name="shortBio" class="form-textarea" style="min-height:70px;">${esc(u.shortBio || '')}</textarea>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Account Status</label>
          <select name="accountStatus" class="form-select">
            <option value="Active" ${u.accountStatus !== 'Suspended' ? 'selected' : ''}>Active</option>
            <option value="Suspended" ${u.accountStatus === 'Suspended' ? 'selected' : ''}>Suspended</option>
          </select>
        </div>
        <div class="form-group" style="justify-content:center;">
          <label class="credit-check-item" style="margin-top:20px;font-weight:600;">
            <input type="checkbox" name="isPublicProfile" ${u.isPublicProfile !== false ? 'checked' : ''} />
            <span>Show in Public Researcher Directory</span>
          </label>
        </div>
      </div>

      <div class="modal-footer-btns">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-navy">Save User Account</button>
      </div>
    </form>
  `);

  el('formAdminUser').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await apiCall('adminSaveUser', {
        userId: isEdit ? u.userId : '',
        googleEmail: fd.get('googleEmail'),
        displayName: fd.get('displayName'),
        affiliation: fd.get('affiliation'),
        globalRole: fd.get('globalRole'),
        researchInterests: fd.get('researchInterests'),
        shortBio: fd.get('shortBio'),
        accountStatus: fd.get('accountStatus'),
        isPublicProfile: fd.get('isPublicProfile') === 'on'
      });
      closeModal();
      showToast(res.message, 'success');
      await initGlobalAdminConsole();
      await loadPublicBootstrap(true);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

async function confirmAdminDeleteUserAction(userId, displayName) {
  if (!confirm(`Permanently delete user "${displayName}" and cascade-remove all of their domain & project memberships?`)) return;
  try {
    const res = await apiCall('adminDeleteUser', { userId });
    showToast(res.message, 'success');
    await initGlobalAdminConsole();
    await loadPublicBootstrap(true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderAdminDomainsTable() {
  const groups = STATE.manageableGroups || [];
  el('adminDomainsTableWrap').innerHTML = `
    <table class="data-table">
      <thead>
        <tr>
          <th>Code</th>
          <th>Domain Name</th>
          <th>Status</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${groups.map(g => `
          <tr>
            <td><span class="mono-badge">${esc(g.GroupCode)}</span></td>
            <td style="font-weight:700;color:#0B2545;">${esc(g.GroupName)}</td>
            <td>${esc(g.Status)}</td>
            <td>
              <div class="toolbar-controls">
                <button type="button" class="btn btn-outline btn-xs" onclick="jumpToDomainConsole('${escJs(g.GroupID)}')">Open Console</button>
                <button type="button" class="btn btn-outline btn-xs" onclick="editAdminGroupById('${escJs(g.GroupID)}')">Edit</button>
                <button type="button" class="btn btn-danger btn-xs" onclick="confirmAdminDeleteDomainAction('${escJs(g.GroupID)}', '${escJs(g.GroupCode)}')">Delete Domain</button>
              </div>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function editAdminGroupById(groupId) {
  const g = (STATE.manageableGroups || []).find(x => x.GroupID === groupId);
  if (g) openDomainModal(g);
}

function renderAdminPostsList() {
  const ov = STATE.publicOverview || {};
  const all = [...(ov.announcements || []), ...(ov.groupNews || [])];
  if (all.length === 0) {
    el('adminPostsListWrap').innerHTML = `<div class="empty-state">No posts published yet.</div>`;
    return;
  }
  el('adminPostsListWrap').innerHTML = all.map(p => `
    <div class="subcard">
      <div class="subcard-top">
        <div>
          <span class="mono-badge">${esc(p.scope)}</span>
          ${p.groupCode ? `<span class="mono-tag">${esc(p.groupCode)}</span>` : ''}
          <strong> ${esc(p.title)}</strong>
          <span class="text-xs text-muted"> (${esc(p.publishedAt)})</span>
        </div>
        <div class="toolbar-controls">
          <button type="button" class="btn btn-outline btn-xs" onclick="editPostById('${escJs(p.postId)}', '${escJs(p.scope)}')">Edit</button>
          <button type="button" class="btn btn-danger btn-xs" onclick="confirmDeletePost('${escJs(p.postId)}')">Delete</button>
        </div>
      </div>
    </div>
  `).join('');
}

async function loadAdminAuditLogs() {
  try {
    const res = await apiCall('adminListAuditLogs', { limit: 100 });
    const logs = res.logs || [];
    if (logs.length === 0) {
      el('adminAuditTableWrap').innerHTML = `<div class="empty-state">No audit log entries recorded yet.</div>`;
      return;
    }
    el('adminAuditTableWrap').innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Timestamp</th>
            <th>Actor</th>
            <th>Action</th>
            <th>Target</th>
            <th>Summary</th>
          </tr>
        </thead>
        <tbody>
          ${logs.map(lg => `
            <tr>
              <td class="mono-num text-xs">${esc(lg.Timestamp)}</td>
              <td class="text-xs">${esc(lg.ActorEmail || lg.ActorUserID)}</td>
              <td><span class="mono-badge">${esc(lg.Action)}</span></td>
              <td class="text-xs">${esc(lg.TargetType)} (${esc(lg.TargetID)})</td>
              <td class="text-xs">${esc(lg.Summary)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function downloadFullJsonBackupAction() {
  try {
    showToast('Preparing 11-sheet JSON backup…');
    const res = await apiCall('adminExportBackup', {});
    const blob = new Blob([JSON.stringify(res.backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TRCP_Backup_${todayDDMMYYYYClient().replace(/\//g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Full portal JSON backup downloaded!', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderAdminSettingsForm() {
  const s = STATE.adminSettings || {};
  const keys = [
    ['PORTAL_TITLE', 'Portal Header Title'],
    ['PORTAL_SUBTITLE', 'Portal Header Subtitle'],
    ['PORTAL_URL', 'Public Portal URL (used in outbound email buttons)'],
    ['FUNDING_PORTAL_URL', 'Grant Application Portal URL (funding.tereconet.com)'],
    ['GOOGLE_CLIENT_ID', 'Google OAuth 2.0 Web Client ID'],
    ['CONTACT_EMAIL', 'Footer Administrative Contact Email'],
    ['FUNDING_DISCLAIMER', 'Funding Disclaimer Notice Text']
  ];

  const form = el('formAdminSettings');
  form.innerHTML = keys.map(([k, label]) => `
    <div class="form-group">
      <label class="form-label">${esc(label)} (<code>${esc(k)}</code>)</label>
      ${k === 'FUNDING_DISCLAIMER'
        ? `<textarea name="${esc(k)}" class="form-textarea">${esc(s[k] || '')}</textarea>`
        : `<input type="text" name="${esc(k)}" class="form-input" value="${esc(s[k] || '')}" />`}
    </div>
  `).join('') + `
    <div>
      <button type="submit" class="btn btn-navy">Save Portal Configuration</button>
    </div>
  `;

  form.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const updates = {};
    keys.forEach(([k]) => { updates[k] = fd.get(k); });
    try {
      const res = await apiCall('adminSaveSettings', { settings: updates });
      STATE.adminSettings = res.settings;
      showToast('Settings saved!', 'success');
      await loadPublicBootstrap(true);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
}

/* ==========================================================================
 * MODAL, TOAST & FORMATTING HELPERS
 * ========================================================================== */
function openModal(title, bodyHtml, wide = false) {
  el('modalTitle').textContent = title;
  el('modalBody').innerHTML = bodyHtml;
  el('modalPanel').classList.toggle('modal-panel-wide', Boolean(wide));
  el('modalBackdrop').classList.remove('hidden');
}

function closeModal() {
  el('modalBackdrop').classList.add('hidden');
  el('modalBody').innerHTML = '';
}

function showToast(message, type = 'info') {
  const container = el('toastContainer');
  const div = document.createElement('div');
  div.className = 'toast' + (type === 'error' ? ' toast-error' : (type === 'success' ? ' toast-success' : ''));
  div.textContent = message;
  container.appendChild(div);
  setTimeout(() => {
    if (div.parentNode) div.parentNode.removeChild(div);
  }, 4800);
}

function testUrlInput(inputId) {
  const val = (el(inputId) && el(inputId).value || '').trim();
  if (!val || !/^https?:\/\//i.test(val)) {
    showToast('Enter a valid https:// link first to test it.', 'error');
    return;
  }
  window.open(val, '_blank', 'noopener');
}

function renderStagePill(stage) {
  const s = String(stage || '');
  let cls = 'status-pill-blue';
  if (s.startsWith('1.') || s.startsWith('2.')) cls = 'status-pill-green';
  else if (s.startsWith('6.')) cls = 'status-pill-slate';
  return `<span class="status-pill ${cls}">${esc(s)}</span>`;
}

function formatDoiUrl(doiOrUrl) {
  const s = String(doiOrUrl || '').trim();
  if (!s) return '#';
  if (/^https?:\/\//i.test(s)) return s;
  return 'https://doi.org/' + s.replace(/^doi:\s*/i, '');
}

function formatOrcidUrl(orcid) {
  const s = String(orcid || '').trim();
  if (/^https?:\/\//i.test(s)) return s;
  return 'https://orcid.org/' + s;
}

function getInitials(name) {
  const parts = String(name || 'TR').replace(/^(TS\.|PGS\.|GS\.|ThS\.|Dr\.|Prof\.|Mr\.|Ms\.)\s*/i, '').trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function todayDDMMYYYYClient() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function safeReadJson(str) {
  if (!str) return null;
  try { return JSON.parse(str); } catch (e) { return null; }
}

function el(id) {
  return document.getElementById(id);
}

function esc(str) {
  return String(str === undefined || str === null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escJs(str) {
  return String(str === undefined || str === null ? '' : str)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"');
}

function linkifyText(str) {
  const escaped = esc(str);
  return escaped.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1 ↗</a>');
}
