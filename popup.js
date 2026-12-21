// Status
function updateStatus(msg, isProcessing = false) {
    const statusText = document.getElementById('status-text');
    const statusBar = document.getElementById('status');
    
    if (statusText && statusBar) {
        statusText.innerText = msg;
        if (isProcessing) {
            statusBar.classList.add('processing');
        } else {
            statusBar.classList.remove('processing');
        }
    } else {
        const oldStatus = document.getElementById('status');
        if (oldStatus) oldStatus.textContent = msg;
    }
}

async function handleAction(pdf) {
    updateStatus(pdf ? "Đang chuẩn bị in…" : "Đang chuẩn bị tải lại tài liệu…", true);
    
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const page = tab?.url && new URL(tab.url);
        if (!tab?.id || !page || !/^https?:$/.test(page.protocol) ||
            !/(^|\.)studocu\.(com|vn)$/.test(page.hostname)) {
            updateStatus('Hãy mở tài liệu Studocu trước.');
            return;
        }
        if (pdf && !page.pathname.includes('/document/')) {
            updateStatus('Hãy mở tài liệu Studocu trước.');
            return;
        }
        if (pdf) {
            const target = { tabId: tab.id };
            const [{ documentId }] = await chrome.scripting.executeScript({ target, files: ['viewer.js'] });
            const current = { tabId: tab.id, documentIds: [documentId] };
            await chrome.scripting.insertCSS({ target: current, files: ['viewer_styles.css'] });
            const [{ result }] = await chrome.scripting.executeScript({
                target: current, func: () => runCleanViewer()
            });
            if (result === 'empty') {
                updateStatus('Chưa tìm thấy trang nào. Hãy chờ tài liệu mở rồi thử lại.');
            } else if (result === 'cancelled') {
                updateStatus('Đã hủy tạo PDF.');
            } else {
                updateStatus(result === 'print' ? 'Đang mở hộp thoại in…' : 'Không thể kiểm tra tài liệu.');
            }
            return;
        }
        const allCookies = await chrome.cookies.getAll({});
        for (const cookie of allCookies) {
            if (cookie.domain.includes('studocu')) {
                let cleanDomain = cookie.domain.startsWith('.') ? cookie.domain.substring(1) : cookie.domain;
                const protocol = cookie.secure ? "https:" : "http:";
                const url = `${protocol}//${cleanDomain}${cookie.path}`;
                await chrome.cookies.remove({ url: url, name: cookie.name, storeId: cookie.storeId });
            }
        }
        updateStatus('Đang tải lại tài liệu…', true);

        if (page.searchParams.has('sid')) {
            const [{ result }] = await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                func: () => {
                    const url = new URL(location.href);
                    url.searchParams.delete('sid');
                    history.replaceState(history.state, '', url.href);
                    return location.href === url.href;
                }
            });
            if (!result) throw new Error('Không thể bỏ sid khỏi URL.');
        }
        const current = await chrome.tabs.get(tab.id);
        const url = new URL(current.url);
        if (url.origin + url.pathname !== page.origin + page.pathname) throw new Error('Tab đã đổi tài liệu.');
        await chrome.tabs.reload(tab.id, { bypassCache: true });
    } catch (e) {
        updateStatus("Lỗi: " + e.message, false);
    }
}

document.getElementById('clearBtn').addEventListener('click', () => handleAction(false));
document.getElementById('checkBtn').addEventListener('click', () => handleAction(true));
