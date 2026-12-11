// ===== CẤU HÌNH BẮT BUỘC (THAY BẰNG GIÁ TRỊ CỦA BẠN) =====
const API_URL = 'https://script.google.com/macros/s/AKfycbzSpi4D1KaLFIv3JXvkKkbRbO5MBoQnzfvHv-NJ73WXe6OIWS_OaonrWTHJsuaW3ELmOw/exec';
const CLIENT_ID = '1006383027526-6sro5ug8mi840bgd072v54vaof5dmkl3.apps.googleusercontent.com';
// =========================================================

const TOKEN_KEY = 'ai_teacher_id_token';
let vocabularyList = [];
let templatesList = [];
let historyList = [];
let adminUsersList = [];

let currentFeature = 'lesson_plan';
let currentHistoryFilter = '';
let editingTplRow = null;

if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('./sw.js').catch(function () {});
  });
}

window.addEventListener('load', function () {
  bindUIEvents();
  initGoogleSignIn();

  const savedToken = localStorage.getItem(TOKEN_KEY);
  if (savedToken) {
    verifyAndLoadApp(savedToken);
  }
});

function initGoogleSignIn() {
  let attempts = 0;
  const timer = setInterval(function () {
    attempts++;
    if (window.google && window.google.accounts && window.google.accounts.id) {
      clearInterval(timer);
      google.accounts.id.initialize({
        client_id: CLIENT_ID,
        callback: handleCredentialResponse
      });
      renderGoogleButton();
    } else if (attempts > 30) {
      clearInterval(timer);
      showLoginError('Không tải được dịch vụ Google Sign-In. Vui lòng kiểm tra mạng và tải lại trang.');
    }
  }, 200);
}

function renderGoogleButton() {
  const container = document.getElementById('googleBtnContainer');
  container.innerHTML = '';
  google.accounts.id.renderButton(container, {
    theme: 'outline',
    size: 'medium',
    text: 'signin_with',
    shape: 'pill',
    width: 260
  });
}

function handleCredentialResponse(response) {
  if (!response || !response.credential) {
    showLoginError('Đăng nhập không thành công, vui lòng thử lại.');
    return;
  }
  localStorage.setItem(TOKEN_KEY, response.credential);
  verifyAndLoadApp(response.credential);
}

async function verifyAndLoadApp(idToken) {
  hideEl('loginError');
  document.getElementById('loginPromptText').textContent = 'Đang kiểm tra quyền truy cập...';

  try {
    const res = await postToGAS({
      id_token: idToken,
      action: 'init'
    });

    if (!res.ok) {
      handleAuthError(res);
      return;
    }

    document.getElementById('userName').textContent = res.user.name || 'Giáo viên';
    document.getElementById('userEmail').textContent = res.user.email || '';

    vocabularyList = Array.isArray(res.vocabulary) ? res.vocabulary : [];
    templatesList = Array.isArray(res.templates) ? res.templates : [];
    historyList = Array.isArray(res.history) ? res.history : [];

    populateGradeSelect();
    updateFeatureUI();
    renderHistoryList();

    const isAdmin = res.user && String(res.user.role || '').toLowerCase() === 'admin';
    document.getElementById('tabBtnAdmin').classList.toggle('hidden', !isAdmin);
    document.querySelector('.main-tabs').classList.toggle('has-admin', isAdmin);
    adminUsersList = isAdmin && Array.isArray(res.users) ? res.users : [];
    if (isAdmin) {
      renderAdminUsers();
    }
    switchMainTab('compose');
    
    hideEl('loginSection');
    showEl('appSection');
  } catch (err) {
    showLoginError('Lỗi kết nối máy chủ: ' + err.message);
  }
}

function bindUIEvents() {
  // Chuyển 2 Tab chính
  document.getElementById('tabBtnCompose').addEventListener('click', function () {
    switchMainTab('compose');
  });
  document.getElementById('tabBtnHistory').addEventListener('click', function () {
    switchMainTab('history');
  });
  document.getElementById('tabBtnAdmin').addEventListener('click', function () {
    switchMainTab('admin');
  });
  document.getElementById('saveSyncAdminBtn').addEventListener('click', handleAdminSaveSync);
  document.getElementById('addTeacherBtn').addEventListener('click', handleAddTeacher);
  // Chọn 5 tính năng
  document.querySelectorAll('#featurePills .feature-pill').forEach(function (btn) {
    btn.addEventListener('click', function () {
      currentFeature = btn.getAttribute('data-feature');
      document.querySelectorAll('#featurePills .feature-pill').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      hideEl('tplEditorBox');
      hideEl('tplManageBox');
      updateFeatureUI();
    });
  });

  // Lọc kho tài liệu
  document.querySelectorAll('#historyFilterPills .feature-pill').forEach(function (btn) {
    btn.addEventListener('click', function () {
      currentHistoryFilter = btn.getAttribute('data-filter');
      document.querySelectorAll('#historyFilterPills .feature-pill').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      renderHistoryList();
    });
  });

  document.getElementById('historySearchInput').addEventListener('input', renderHistoryList);
  document.getElementById('refreshHistoryBtn').addEventListener('click', refreshHistory);

  // Từ vựng
  document.getElementById('gradeSelect').addEventListener('change', populateTopicSelect);
  document.getElementById('topicSelect').addEventListener('change', updateVocabPreview);

  // Quản lý mẫu nhanh của giáo viên
  document.getElementById('openSaveTplBtn').addEventListener('click', openNewTemplateEditor);
  document.getElementById('toggleManageTplBtn').addEventListener('click', function () {
    hideEl('tplEditorBox');
    document.getElementById('tplManageBox').classList.toggle('hidden');
    renderManageTemplates();
  });
  document.getElementById('cancelTplEditBtn').addEventListener('click', function () {
    hideEl('tplEditorBox');
  });
  document.getElementById('saveTplConfirmBtn').addEventListener('click', handleSaveTemplate);

  // Đăng xuất
  document.getElementById('logoutBtn').addEventListener('click', function () {
    localStorage.removeItem(TOKEN_KEY);
    if (window.google && google.accounts && google.accounts.id) {
      google.accounts.id.disableAutoSelect();
    }
    hideEl('appSection');
    hideEl('resultBox');
    showEl('loginSection');
    document.getElementById('loginPromptText').textContent =
      'Đăng nhập bằng Gmail đã được cấp quyền.';
  });

  // Submit form tạo Docs
  document.getElementById('generateForm').addEventListener('submit', handleGenerateSubmit);
}

function switchMainTab(tabName) {
  document.getElementById('tabBtnCompose').classList.toggle('active', tabName === 'compose');
  document.getElementById('tabBtnHistory').classList.toggle('active', tabName === 'history');
  document.getElementById('tabBtnAdmin').classList.toggle('active', tabName === 'admin');

  document.getElementById('tabCompose').classList.toggle('hidden', tabName !== 'compose');
  document.getElementById('tabHistory').classList.toggle('hidden', tabName !== 'history');
  document.getElementById('tabAdmin').classList.toggle('hidden', tabName !== 'admin');
}

function updateFeatureUI() {
  const isComment = currentFeature === 'student_comments';
  document.getElementById('studentPrivacyNotice').classList.toggle('hidden', !isComment);
  document.getElementById('vocabSection').classList.toggle('hidden', isComment);

  const input = document.getElementById('userInput');
  if (isComment) {
    input.placeholder = 'Chọn mẫu ở trên hoặc nhập mã số HS:\nHS01 - An: nhớ từ tốt, phát âm rõ\nHS02 - Bình: cần luyện thêm viết câu...';
  } else {
    input.placeholder = 'Chọn 1 mẫu nhanh ở trên hoặc tự gõ yêu cầu chi tiết...';
  }

  renderTemplatesChips();
  renderManageTemplates();
}

// ==========================================
// MẪU NHANH CỦA GIÁO VIÊN
// ==========================================
function renderTemplatesChips() {
  const container = document.getElementById('templatesChips');
  const items = templatesList.filter(function (t) { return t.feature === currentFeature; });

  container.innerHTML = '';
  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'tpl-empty-hint';
    empty.textContent = 'Chưa có mẫu riêng cho mục này. Bấm "+ Lưu mẫu" để tự tạo!';
    container.appendChild(empty);
    return;
  }

  items.forEach(function (tpl) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tpl-chip';
    btn.textContent = tpl.label;
    btn.addEventListener('click', function () {
      const input = document.getElementById('userInput');
      input.value = tpl.content;
      input.focus();
    });
    container.appendChild(btn);
  });
}

function openNewTemplateEditor() {
  editingTplRow = null;
  hideEl('tplManageBox');
  document.getElementById('tplEditorTitle').textContent = 'Lưu thành mẫu nhanh mới';
  document.getElementById('tplLabelInput').value = '';
  document.getElementById('tplContentInput').value = document.getElementById('userInput').value.trim();
  showEl('tplEditorBox');
}

function renderManageTemplates() {
  const container = document.getElementById('tplManageList');
  const items = templatesList.filter(function (t) { return t.feature === currentFeature; });

  container.innerHTML = '';
  if (items.length === 0) {
    container.innerHTML = '<div class="tpl-empty-hint">Chưa có mẫu nào trong mục này.</div>';
    return;
  }

  items.forEach(function (tpl) {
    const box = document.createElement('div');
    box.className = 'tpl-manage-item';

    const title = document.createElement('strong');
    title.textContent = tpl.label;

    const preview = document.createElement('p');
    preview.textContent = tpl.content.length > 90 ? tpl.content.substring(0, 90) + '...' : tpl.content;

    const acts = document.createElement('div');
    acts.className = 'tpl-panel-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn-tiny';
    editBtn.textContent = 'Sửa';
    editBtn.addEventListener('click', function () {
      editingTplRow = tpl.row;
      hideEl('tplManageBox');
      document.getElementById('tplEditorTitle').textContent = 'Chỉnh sửa mẫu nhanh';
      document.getElementById('tplLabelInput').value = tpl.label;
      document.getElementById('tplContentInput').value = tpl.content;
      showEl('tplEditorBox');
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-del-sm';
    delBtn.style.padding = '4px 8px';
    delBtn.style.fontSize = '12px';
    delBtn.textContent = 'Xóa';
    delBtn.addEventListener('click', function () {
      handleDeleteTemplate(tpl, delBtn);
    });

    acts.appendChild(editBtn);
    acts.appendChild(delBtn);
    box.appendChild(title);
    box.appendChild(preview);
    box.appendChild(acts);
    container.appendChild(box);
  });
}

async function handleSaveTemplate() {
  const label = document.getElementById('tplLabelInput').value.trim();
  const content = document.getElementById('tplContentInput').value.trim();
  if (!label || !content) {
    alert('Vui lòng nhập đủ Tên mẫu ngắn và Nội dung mẫu.');
    return;
  }

  const idToken = localStorage.getItem(TOKEN_KEY);
  if (!idToken) {
    handleAuthError({ error_code: 'TOKEN_EXPIRED', message: 'Phiên đăng nhập đã hết hạn.' });
    return;
  }

  const btn = document.getElementById('saveTplConfirmBtn');
  btn.disabled = true;
  btn.textContent = 'Đang lưu...';

  try {
    const res = await postToGAS({
      id_token: idToken,
      action: 'save_template',
      row: editingTplRow,
      feature: currentFeature,
      label: label,
      content: content
    });

    if (!res.ok) {
      if (res.error_code === 'TOKEN_EXPIRED' || res.error_code === 'UNAUTHORIZED') {
        handleAuthError(res);
      } else {
        alert(res.message || 'Không lưu được mẫu.');
      }
      return;
    }

    templatesList = Array.isArray(res.templates) ? res.templates : [];
    renderTemplatesChips();
    renderManageTemplates();
    hideEl('tplEditorBox');
  } catch (err) {
    alert('Lỗi kết nối: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Lưu mẫu';
  }
}

async function handleDeleteTemplate(tpl, btn) {
  if (!confirm('Xóa mẫu "' + tpl.label + '" khỏi danh sách của bạn?')) return;

  const idToken = localStorage.getItem(TOKEN_KEY);
  if (!idToken) {
    handleAuthError({ error_code: 'TOKEN_EXPIRED', message: 'Phiên đăng nhập đã hết hạn.' });
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Đang xóa...';

  try {
    const res = await postToGAS({
      id_token: idToken,
      action: 'delete_template',
      row: tpl.row,
      label: tpl.label
    });

    if (!res.ok) {
      if (res.error_code === 'TOKEN_EXPIRED' || res.error_code === 'UNAUTHORIZED') {
        handleAuthError(res);
      } else {
        alert(res.message || 'Không xóa được mẫu.');
        btn.disabled = false;
        btn.textContent = 'Xóa';
      }
      return;
    }

    templatesList = Array.isArray(res.templates) ? res.templates : [];
    renderTemplatesChips();
    renderManageTemplates();
  } catch (err) {
    alert('Lỗi kết nối: ' + err.message);
    btn.disabled = false;
    btn.textContent = 'Xóa';
  }
}

// ==========================================
// TỪ VỰNG & TẠO GOOGLE DOCS
// ==========================================
function populateGradeSelect() {
  const gradeSelect = document.getElementById('gradeSelect');
  gradeSelect.innerHTML = '<option value="">-- Không chọn từ kho --</option>';

  const grades = [];
  vocabularyList.forEach(function (item) {
    if (item.grade && grades.indexOf(item.grade) === -1) {
      grades.push(item.grade);
    }
  });

  grades.forEach(function (g) {
    const opt = document.createElement('option');
    opt.value = g;
    opt.textContent = g;
    gradeSelect.appendChild(opt);
  });

  populateTopicSelect();
}

function populateTopicSelect() {
  const grade = document.getElementById('gradeSelect').value;
  const topicSelect = document.getElementById('topicSelect');

  if (!grade) {
    topicSelect.innerHTML = '<option value="">-- Chọn khối lớp trước --</option>';
    updateVocabPreview();
    return;
  }

  topicSelect.innerHTML = '<option value="">-- Không chọn chủ đề --</option>';
  vocabularyList
    .filter(function (item) { return item.grade === grade; })
    .forEach(function (item) {
      const opt = document.createElement('option');
      opt.value = item.topic;
      opt.textContent = item.topic;
      topicSelect.appendChild(opt);
    });

  updateVocabPreview();
}

function updateVocabPreview() {
  const grade = document.getElementById('gradeSelect').value;
  const topic = document.getElementById('topicSelect').value;
  const preview = document.getElementById('vocabPreview');

  if (!grade || !topic) {
    preview.classList.add('hidden');
    preview.textContent = '';
    return;
  }

  const found = vocabularyList.find(function (item) {
    return item.grade === grade && item.topic === topic;
  });

  if (found && found.words) {
    preview.textContent = 'Từ vựng kèm theo: ' + found.words;
    preview.classList.remove('hidden');
  } else {
    preview.classList.add('hidden');
  }
}

async function handleGenerateSubmit(event) {
  event.preventDefault();
  hideEl('formError');
  hideEl('resultBox');

  const idToken = localStorage.getItem(TOKEN_KEY);
  if (!idToken) {
    handleAuthError({ error_code: 'TOKEN_EXPIRED', message: 'Phiên đăng nhập đã hết hạn.' });
    return;
  }

  const isComment = currentFeature === 'student_comments';
  const grade = document.getElementById('gradeSelect').value;
  const topic = document.getElementById('topicSelect').value;
  const lessonInfo = document.getElementById('lessonInfoInput').value.trim();
  const userInput = document.getElementById('userInput').value.trim();

  if (isComment && !userInput) {
    showFormError('Vui lòng nhập danh sách mã học sinh cần nhận xét.');
    return;
  }
  if (!isComment && !topic && !lessonInfo && !userInput) {
    showFormError('Vui lòng chọn Chủ đề hoặc nhập thông tin bài dạy / yêu cầu.');
    return;
  }

  const submitBtn = document.getElementById('submitBtn');
  submitBtn.disabled = true;
  showEl('statusMsg');

  try {
    const res = await postToGAS({
      id_token: idToken,
      action: 'generate',
      feature: currentFeature,
      grade: isComment ? '' : grade,
      topic: isComment ? '' : topic,
      lesson_info: isComment ? '' : lessonInfo,
      user_input: userInput
    });

    if (!res.ok) {
      if (res.error_code === 'TOKEN_EXPIRED' || res.error_code === 'UNAUTHORIZED') {
        handleAuthError(res);
      } else {
        showFormError(res.message || 'Có lỗi xảy ra, vui lòng thử lại.');
      }
      return;
    }

    document.getElementById('resultMeta').textContent =
      res.title + ' (Model: ' + res.model + ')';
    document.getElementById('openDocLink').href = res.doc_url;
    showEl('resultBox');

    if (Array.isArray(res.history)) {
      historyList = res.history;
      renderHistoryList();
    }
  } catch (err) {
    showFormError('Lỗi kết nối mạng hoặc hết thời gian chờ: ' + err.message);
  } finally {
    submitBtn.disabled = false;
    hideEl('statusMsg');
  }
}

// ==========================================
// TAB 2: KHO TÀI LIỆU ĐÃ SOẠN
// ==========================================
function renderHistoryList() {
  document.getElementById('historyCountBadge').textContent = historyList.length;

  const container = document.getElementById('historyList');
  const keyword = document.getElementById('historySearchInput').value.trim().toLowerCase();

  const filtered = historyList.filter(function (item) {
    const matchType = !currentHistoryFilter || item.feature === currentHistoryFilter;
    const matchText = !keyword || (item.title && item.title.toLowerCase().indexOf(keyword) !== -1);
    return matchType && matchText;
  });

  if (filtered.length === 0) {
    container.innerHTML = '<div class="history-empty">Không có tài liệu phù hợp.</div>';
    return;
  }

  container.innerHTML = '';
  filtered.forEach(function (item) {
    const card = document.createElement('div');
    card.className = 'history-item';

    const titleEl = document.createElement('div');
    titleEl.className = 'history-title';
    titleEl.textContent = item.title || '(Không tiêu đề)';

    const metaEl = document.createElement('div');
    metaEl.className = 'history-meta';
    metaEl.textContent = item.timestamp + (item.model ? ' • ' + item.model : '');

    const actions = document.createElement('div');
    actions.className = 'history-actions';

    const openBtn = document.createElement('a');
    openBtn.className = 'btn-open-sm';
    openBtn.href = item.doc_url;
    openBtn.target = '_blank';
    openBtn.rel = 'noopener noreferrer';
    openBtn.textContent = 'Mở Docs';

    const copyBtn = document.createElement('button');
    copyBtn.className = 'btn-copy-sm';
    copyBtn.type = 'button';
    copyBtn.textContent = 'Copy link';
    copyBtn.addEventListener('click', function () {
      copyTextSafe(item.doc_url, copyBtn);
    });

    const delBtn = document.createElement('button');
    delBtn.className = 'btn-del-sm';
    delBtn.type = 'button';
    delBtn.textContent = 'Xóa';
    delBtn.addEventListener('click', function () {
      handleDeleteDoc(item.doc_url, delBtn);
    });

    actions.appendChild(openBtn);
    actions.appendChild(copyBtn);
    actions.appendChild(delBtn);
    card.appendChild(titleEl);
    card.appendChild(metaEl);
    card.appendChild(actions);
    container.appendChild(card);
  });
}

function copyTextSafe(text, btn) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function () {
      showCopiedFeedback(btn);
    }).catch(function () {
      fallbackCopy(text, btn);
    });
  } else {
    fallbackCopy(text, btn);
  }
}

function fallbackCopy(text, btn) {
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    showCopiedFeedback(btn);
  } catch (_) {}
  document.body.removeChild(ta);
}

function showCopiedFeedback(btn) {
  const old = btn.textContent;
  btn.textContent = 'Đã copy!';
  setTimeout(function () {
    btn.textContent = old;
  }, 1500);
}

async function refreshHistory() {
  const idToken = localStorage.getItem(TOKEN_KEY);
  if (!idToken) return;

  const btn = document.getElementById('refreshHistoryBtn');
  btn.disabled = true;
  btn.textContent = 'Đang tải...';

  try {
    const res = await postToGAS({ id_token: idToken, action: 'history' });
    if (!res.ok) {
      if (res.error_code === 'TOKEN_EXPIRED' || res.error_code === 'UNAUTHORIZED') {
        handleAuthError(res);
      }
      return;
    }
    historyList = Array.isArray(res.history) ? res.history : [];
    renderHistoryList();
  } catch (err) {
    alert('Không tải lại được danh sách: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Tải lại';
  }
}

async function handleDeleteDoc(docUrl, btn) {
  if (!confirm('Đưa file Google Docs này vào Thùng rác Drive và xóa khỏi danh sách?')) {
    return;
  }

  const idToken = localStorage.getItem(TOKEN_KEY);
  if (!idToken) {
    handleAuthError({ error_code: 'TOKEN_EXPIRED', message: 'Phiên đăng nhập đã hết hạn.' });
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Đang xóa...';

  try {
    const res = await postToGAS({
      id_token: idToken,
      action: 'delete_doc',
      doc_url: docUrl
    });

    if (!res.ok) {
      if (res.error_code === 'TOKEN_EXPIRED' || res.error_code === 'UNAUTHORIZED') {
        handleAuthError(res);
      } else {
        alert(res.message || 'Không xóa được tài liệu.');
        btn.disabled = false;
        btn.textContent = 'Xóa';
      }
      return;
    }

    historyList = Array.isArray(res.history) ? res.history : [];
    renderHistoryList();
  } catch (err) {
    alert('Lỗi kết nối: ' + err.message);
    btn.disabled = false;
    btn.textContent = 'Xóa';
  }
}

// ==========================================
// HÀM DÙNG CHUNG
// ==========================================
async function postToGAS(payload) {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8'
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    throw new Error('HTTP ' + response.status);
  }
  return await response.json();
}

function handleAuthError(res) {
  localStorage.removeItem(TOKEN_KEY);
  hideEl('appSection');
  showEl('loginSection');

  if (res.error_code === 'TOKEN_EXPIRED') {
    document.getElementById('loginPromptText').textContent =
      'Phiên đăng nhập (1 giờ) đã hết hạn. Bấm nút bên dưới để đăng nhập lại 1 chạm (nội dung đang gõ vẫn được giữ).';
    if (window.google && google.accounts && google.accounts.id) {
      google.accounts.id.prompt();
    }
  } else {
    document.getElementById('loginPromptText').textContent =
      'Đăng nhập bằng Gmail giáo viên đã được cấp quyền để bắt đầu.';
  }

  showLoginError(res.message || 'Vui lòng đăng nhập lại.');
}

function showLoginError(msg) {
  const el = document.getElementById('loginError');
  el.textContent = msg;
  el.classList.remove('hidden');
}

function showFormError(msg) {
  const el = document.getElementById('formError');
  el.textContent = msg;
  el.classList.remove('hidden');
}

function showEl(id) {
  document.getElementById(id).classList.remove('hidden');
}

function hideEl(id) {
  document.getElementById(id).classList.add('hidden');
}

// ==========================================
// TAB 3: QUẢN TRỊ (CHỈ ADMIN)
// ==========================================
function renderAdminUsers() {
  const container = document.getElementById('adminUsersList');
  container.innerHTML = '';

  adminUsersList.forEach(function (u) {
    const card = document.createElement('div');
    card.className = 'admin-user-card';

    if (u.role === 'admin') {
      card.innerHTML = '';
      const strong = document.createElement('strong');
      strong.textContent = (u.name || 'Admin') + ' (' + u.email + ')';
      const note = document.createElement('div');
      note.style.fontSize = '12px';
      note.style.color = '#6b7280';
      note.textContent = 'Tài khoản Quản trị viên (giữ nguyên để tránh tự khóa).';
      card.appendChild(strong);
      card.appendChild(note);
      container.appendChild(card);
      return;
    }

    card.setAttribute('data-row', u.row);

    const lblName = document.createElement('label');
    lblName.textContent = 'Tên giáo viên (Dòng ' + u.row + ')';
    const inpName = document.createElement('input');
    inpName.type = 'text';
    inpName.className = 'adm-name';
    inpName.value = u.name || '';

    const lblEmail = document.createElement('label');
    lblEmail.textContent = 'Gmail đăng nhập';
    const inpEmail = document.createElement('input');
    inpEmail.type = 'text';
    inpEmail.className = 'adm-email';
    inpEmail.value = u.email || '';

    const chkWrap = document.createElement('label');
    chkWrap.className = 'checkbox-row';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.className = 'adm-active';
    chk.checked = Boolean(u.active);
    const chkText = document.createElement('span');
    chkText.textContent = 'Đang hoạt động (Active)';

    chkWrap.appendChild(chk);
    chkWrap.appendChild(chkText);

    card.appendChild(lblName);
    card.appendChild(inpName);
    card.appendChild(lblEmail);
    card.appendChild(inpEmail);
    card.appendChild(chkWrap);
    container.appendChild(card);
  });
}

async function handleAdminSaveSync() {
  const idToken = localStorage.getItem(TOKEN_KEY);
  if (!idToken) {
    handleAuthError({ error_code: 'TOKEN_EXPIRED', message: 'Phiên đăng nhập đã hết hạn.' });
    return;
  }

  const payloadUsers = [];
  let hasInvalid = false;

  document.querySelectorAll('#adminUsersList .admin-user-card[data-row]').forEach(function (card) {
    const row = Number(card.getAttribute('data-row'));
    const name = card.querySelector('.adm-name').value.trim();
    const email = card.querySelector('.adm-email').value.trim();
    const active = card.querySelector('.adm-active').checked;
    if (!email || email.indexOf('@') === -1) {
      hasInvalid = true;
    }
    payloadUsers.push({ row: row, name: name, email: email, active: active });
  });

  if (hasInvalid) {
    alert('Có dòng chưa nhập Gmail hợp lệ, vui lòng kiểm tra lại.');
    return;
  }

  const btn = document.getElementById('saveSyncAdminBtn');
  const resBox = document.getElementById('adminSyncResult');
  btn.disabled = true;
  btn.textContent = 'Đang lưu & đồng bộ Drive...';
  resBox.classList.add('hidden');

  try {
    const res = await postToGAS({
      id_token: idToken,
      action: 'admin_save_sync',
      users: payloadUsers
    });

    if (!res.ok) {
      alert(res.message || 'Không đồng bộ được.');
      return;
    }

    adminUsersList = Array.isArray(res.users) ? res.users : adminUsersList;
    renderAdminUsers();
    resBox.textContent = res.summary || 'Đồng bộ thành công!';
    resBox.classList.remove('hidden');
  } catch (err) {
    alert('Lỗi kết nối: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Lưu & Đồng bộ quyền Drive';
  }
}

async function handleAddTeacher() {
  const name = document.getElementById('newTeacherName').value.trim();
  const email = document.getElementById('newTeacherEmail').value.trim();
  if (!name || !email || email.indexOf('@') === -1) {
    alert('Vui lòng nhập đầy đủ Tên thật và Gmail hợp lệ.');
    return;
  }

  const idToken = localStorage.getItem(TOKEN_KEY);
  if (!idToken) {
    handleAuthError({ error_code: 'TOKEN_EXPIRED', message: 'Phiên đăng nhập đã hết hạn.' });
    return;
  }

  const btn = document.getElementById('addTeacherBtn');
  const resBox = document.getElementById('adminSyncResult');
  btn.disabled = true;
  btn.textContent = 'Đang tạo Folder, Sheet & Cấp quyền...';
  resBox.classList.add('hidden');

  try {
    const res = await postToGAS({
      id_token: idToken,
      action: 'admin_add_teacher',
      name: name,
      email: email
    });

    if (!res.ok) {
      alert(res.message || 'Không thêm được giáo viên.');
      return;
    }

    document.getElementById('newTeacherName').value = '';
    document.getElementById('newTeacherEmail').value = '';
    adminUsersList = Array.isArray(res.users) ? res.users : adminUsersList;
    renderAdminUsers();
    resBox.textContent = res.summary || 'Đã thêm giáo viên thành công!';
    resBox.classList.remove('hidden');
  } catch (err) {
    alert('Lỗi kết nối: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '+ Tạo Folder, Sheet & Cấp quyền';
  }
}
