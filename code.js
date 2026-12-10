// ===== CẤU HÌNH BẮT BUỘC (THAY BẰNG GIÁ TRỊ CỦA BẠN) =====
const API_URL = 'https://script.google.com/macros/s/AKfycbzSpi4D1KaLFIv3JXvkKkbRbO5MBoQnzfvHv-NJ73WXe6OIWS_OaonrWTHJsuaW3ELmOw/exec';
const CLIENT_ID = '1006383027526-6sro5ug8mi840bgd072v54vaof5dmkl3.apps.googleusercontent.com';
// =========================================================

const TOKEN_KEY = 'ai_teacher_id_token';
let vocabularyList = [];

// Đăng ký Service Worker cho PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('./sw.js').catch(function () {});
  });
}

// Khởi tạo ứng dụng khi tải trang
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
    size: 'large',
    text: 'signin_with',
    shape: 'pill',
    width: 280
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

    // Thành công -> Hiện giao diện chính
    document.getElementById('userName').textContent = res.user.name || 'Giáo viên';
    document.getElementById('userEmail').textContent = res.user.email || '';
    vocabularyList = Array.isArray(res.vocabulary) ? res.vocabulary : [];
    populateGradeSelect();

    hideEl('loginSection');
    showEl('appSection');
  } catch (err) {
    showLoginError('Lỗi kết nối máy chủ: ' + err.message);
  }
}

function bindUIEvents() {
  // Đổi tính năng -> hiện cảnh báo bảo mật nếu là Student Comments
  const featureSelect = document.getElementById('featureSelect');
  featureSelect.addEventListener('change', function () {
    const isComment = featureSelect.value === 'student_comments';
    document.getElementById('studentPrivacyNotice').classList.toggle('hidden', !isComment);

    const input = document.getElementById('userInput');
    if (isComment) {
      input.placeholder = 'VD:\nHS01 - An: chăm phát biểu, nhớ từ tốt\nHS02 - Bình: cần luyện thêm phát âm...';
    } else {
      input.placeholder = 'VD: Soạn giáo án Unit 1 tiết 1 (35 phút), lớp sôi nổi, có trò chơi khởi động...';
    }
  });

  // Đổi khối lớp -> lọc danh sách chủ đề từ VOCABULARY
  document.getElementById('gradeSelect').addEventListener('change', populateTopicSelect);
  document.getElementById('topicSelect').addEventListener('change', updateVocabPreview);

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
      'Đăng nhập bằng Gmail giáo viên đã được cấp quyền để bắt đầu.';
  });

  // Gửi yêu cầu tạo Google Docs
  document.getElementById('generateForm').addEventListener('submit', handleGenerateSubmit);
}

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

  const submitBtn = document.getElementById('submitBtn');
  submitBtn.disabled = true;
  showEl('statusMsg');

  try {
    const res = await postToGAS({
      id_token: idToken,
      action: 'generate',
      feature: document.getElementById('featureSelect').value,
      grade: document.getElementById('gradeSelect').value,
      topic: document.getElementById('topicSelect').value,
      user_input: document.getElementById('userInput').value.trim()
    });

    if (!res.ok) {
      if (res.error_code === 'TOKEN_EXPIRED' || res.error_code === 'UNAUTHORIZED') {
        handleAuthError(res);
      } else {
        showFormError(res.message || 'Có lỗi xảy ra, vui lòng thử lại.');
      }
      return;
    }

    // Hiển thị nút mở Google Docs vừa tạo
    document.getElementById('resultMeta').textContent =
      res.title + ' (Model: ' + res.model + ')';
    document.getElementById('openDocLink').href = res.doc_url;
    showEl('resultBox');
  } catch (err) {
    showFormError('Lỗi kết nối mạng hoặc hết thời gian chờ: ' + err.message);
  } finally {
    submitBtn.disabled = false;
    hideEl('statusMsg');
  }
}

// Bắt buộc dùng text/plain;charset=utf-8 để tránh lỗi CORS với Apps Script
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