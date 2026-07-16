// ============================================================================
// 1. GLOBAL VARIABLES & DATABASE INITIALIZATION (OMNI-SYNC)
// ============================================================================
let db;
let currentShopID = localStorage.getItem('smartpos_shop_id') || null; 
let shopName = "My Shop"; 
let waNumber = "";

// Database Arrays
let customersDB = []; 
let productsDB = []; 
let salesHistoryDB = [];
let dueCollectionHistoryDB = []; 
let expensesDB = [];
let holdInvoices = []; 
let cartItems = [];
let trashDB = []; 
let suppliersDB = []; // Supplier Database
let purchaseHistoryDB = []; // Purchase Database
let purchaseCart = []; 

// UI Variables
let currentCustomerDue = 0; 
let cartTotal = 0;
let currentCostTab = 'daily'; 
let salesChart; 
let advAnalyticsChart;
let activeLedgerCus = ""; 
let currentCaptchaCode = "";
let isMaintenanceActive = false;
let currentRole = 'owner'; // Omni-Sync Role Base System

// ============================================================================
// 2. CYBERSECURITY LAYER: XSS SANITIZATION & ENCRYPTION
// ============================================================================
function sanitizeInput(str) {
    if (typeof str !== 'string') return str;
    return str.replace(/[&<>"']/g, function(match) {
        const escape = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
        return escape[match];
    });
}
function encryptData(data) {
    try { return btoa(unescape(encodeURIComponent(JSON.stringify(data)))); } 
    catch (e) { return JSON.stringify(data); }
}
function decryptData(dataStr) {
    try { return JSON.parse(decodeURIComponent(escape(atob(dataStr)))); } 
    catch (e) { return JSON.parse(dataStr); }
}
function verifySecurityToken() {
    let isSuperAdmin = localStorage.getItem('is_super_admin');
    if (isSuperAdmin === 'true') {
        let sessionToken = sessionStorage.getItem('admin_session_active');
        if (sessionToken !== 'verified_by_system') {
            console.warn("🚨 Security Breach Detected! Unauthorized Admin Access.");
            localStorage.removeItem('is_super_admin');
            window.location.reload();
            return false;
        }
    }
    return true;
}

// ============================================================================
// 3. SYSTEM LOAD & FIREBASE INITIALIZATION
// ============================================================================
document.addEventListener("DOMContentLoaded", () => {
    let skeleton = document.getElementById('skeleton-loader');
    if (skeleton) skeleton.style.display = 'flex';
    document.querySelector('.pos-container').style.display = 'none';
    let landing = document.getElementById('saas-landing');
    if (landing) landing.style.display = 'none';

    currentShopID = localStorage.getItem('smartpos_shop_id');
    if (!currentShopID || currentShopID === "null" || currentShopID === "undefined") {
        showLoginPage();
    }
    
    updateOmniSyncStatus();
    applyCustomMenu();
    setTimeout(initRoleSystem, 500);
});

window.addEventListener('online', updateOmniSyncStatus);
window.addEventListener('offline', updateOmniSyncStatus);

window.onload = function() {
    const firebaseConfig = {
        apiKey: "AIzaSyBgMVRoxVXLJCiRny-YQj0Ug-z4g6gt4fQ",
        authDomain: "poss-daad9.firebaseapp.com",
        projectId: "poss-daad9",
        storageBucket: "poss-daad9.firebasestorage.app",
        messagingSenderId: "1056012130294",
        appId: "1:1056012130294:web:351d75ee2b8c9e1f9419d7"
    };

    if (typeof firebase !== 'undefined') {
        if (!firebase.apps.length) firebase.initializeApp(firebaseConfig); 
        db = firebase.firestore();
        db.enablePersistence().catch(err => console.log("Persistence failed: ", err));
        initializeApp();
    } else {
        console.log("Firebase loaded offline.");
        initializeApp();
    }
};

function initializeApp() {
    currentShopID = localStorage.getItem('smartpos_shop_id');
    let isSuperAdmin = localStorage.getItem('is_super_admin');

    verifySecurityToken();
    loadGlobalBrandingFromCloud(); 
    loadGlobalNoticeToUI();
    loadPackageLimitsFromCloud(); 

    if (currentShopID && currentShopID !== "null" && isSuperAdmin !== 'true') {
        let exp = localStorage.getItem('local_expiresAt');
        let active = localStorage.getItem('local_isActive');
        
        if (active === 'false') {
            alert("❌ আপনার অ্যাকাউন্ট সাসপেন্ড করা হয়েছে!");
            return forceLogout();
        } else if (exp && Date.now() > parseInt(exp)) {
            alert("⚠️ অফলাইন মোড: আপনার লাইসেন্সের মেয়াদ শেষ! দয়া করে ইন্টারনেট কানেক্ট করে পেমেন্ট করুন।");
            return forceLogout();
        }
    }

    if (currentShopID && currentShopID !== "null" && currentShopID !== "undefined") {
        checkMaintenanceStatus(() => checkSubscription()); 
    }
    
    updateTime(); 
    setInterval(updateTime, 1000); 
}

function updateOmniSyncStatus() {
    const syncBadge = document.getElementById('network-badge');
    if (!syncBadge) return;
    if (navigator.onLine) {
        syncBadge.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> Omni-Sync Active';
        syncBadge.style.background = '#10b981';
        syncBadge.title = "ডাটা ক্লাউডের সাথে অটোমেটিক সিঙ্ক হচ্ছে";
    } else {
        syncBadge.innerHTML = '<i class="fa-solid fa-cloud-bolt"></i> Omni-Sync Offline (Local)';
        syncBadge.style.background = '#ef4444';
        syncBadge.title = "আপনি এখন অফলাইনে আছেন, ডাটা লোকালি সেভ হচ্ছে";
    }
}

// ============================================================================
// 4. DATA SYNC & CLOUD STORAGE (MERGED OMNI-SYNC)
// ============================================================================

      // ============================================================================
// 4. DATA SYNC & CLOUD STORAGE (SUPER FAST OMNI-SYNC)
// ============================================================================
function loadDataAndSync(shopId) {
    if (!shopId) return;
    loadSettings(); 
    
    // ১. লোকাল ডাটা রিড করা (ইন্টারনেট ছাড়াই সেকেন্ডের মধ্যে লোড হবে)
    let localCus = localStorage.getItem(`pos_${shopId}_customers`); if (localCus) customersDB = decryptData(localCus);
    let localProd = localStorage.getItem(`pos_${shopId}_products`); if (localProd) productsDB = decryptData(localProd);
    let localSale = localStorage.getItem(`pos_${shopId}_sales`); if (localSale) salesHistoryDB = decryptData(localSale);
    let localDue = localStorage.getItem(`pos_${shopId}_due_collections`); if (localDue) dueCollectionHistoryDB = decryptData(localDue);
    let localExp = localStorage.getItem(`pos_${shopId}_expenses`); if (localExp) expensesDB = decryptData(localExp);
    
    let localSup = localStorage.getItem(`pos_${shopId}_suppliers`); if (localSup) suppliersDB = JSON.parse(localSup);
    let localPur = localStorage.getItem(`pos_${shopId}_purchases`); if (localPur) purchaseHistoryDB = JSON.parse(localPur);
    
    // ২. ফায়ারবেসের জন্য অপেক্ষা না করে সাথে সাথেই UI রেন্ডার করে দেওয়া (Instant Load)
    finalizeUIRender();

    let isTrial = shopId.startsWith("TRIAL-");
    if (isTrial || !db || !navigator.onLine) return; 
    
    // ৩. ব্যাকগ্রাউন্ডে ক্লাউড থেকে ডাটা সিঙ্ক করা (ইউজার বুঝতেই পারবে না)
    db.collection('shops').doc(shopId).get().then((doc) => {
        if (doc.exists) { 
            let data = doc.data(); 
            const fixDates = (arr) => { if (!arr) return []; return arr.map(item => { if (item.rawDate && item.rawDate.seconds) { item.rawDate = item.rawDate.seconds * 1000; } return item; }); };
            
            // ক্লাউডে যদি নতুন ডাটা থাকে, তবেই আপডেট করবে
            let isUpdated = false;
            if (data.customers && data.customers.length >= customersDB.length) { customersDB = data.customers; isUpdated = true; }
            if (data.products && data.products.length >= productsDB.length) { productsDB = data.products; isUpdated = true; }
            if (data.sales && data.sales.length >= salesHistoryDB.length) { salesHistoryDB = fixDates(data.sales); isUpdated = true; }
            if (data.due_collections && data.due_collections.length >= dueCollectionHistoryDB.length) { dueCollectionHistoryDB = fixDates(data.due_collections); isUpdated = true; }
            if (data.expenses && data.expenses.length >= expensesDB.length) { expensesDB = fixDates(data.expenses); isUpdated = true; }
            if (data.suppliers && data.suppliers.length >= suppliersDB.length) { suppliersDB = data.suppliers; isUpdated = true; }
            if (data.purchases && data.purchases.length >= purchaseHistoryDB.length) { purchaseHistoryDB = data.purchases; isUpdated = true; }
            
            if(data.settings) {
                localStorage.setItem(`pos_${shopId}_settings`, JSON.stringify(data.settings));
                loadSettings();
            }
            
            shopName = data.shopName || "My Shop"; waNumber = data.waNumber || "";
            localStorage.setItem(`pos_${shopId}_shopname`, shopName); localStorage.setItem(`pos_${shopId}_wanumber`, waNumber);
            localStorage.setItem(`pos_${shopId}_user_name`, data.ownerName || ""); localStorage.setItem(`pos_${shopId}_user_email`, data.email || "");
            if (data.profilePic && data.profilePic.startsWith('data:image')) localStorage.setItem(`pos_${shopId}_user_pic`, data.profilePic); 
            
            saveDataLocally(shopId); 
            
            // যদি ক্লাউড থেকে নতুন ডাটা আসে, তবে শুধু টেবিলগুলো নীরবে একবার আপডেট করে দেবে
            if(isUpdated) {
                renderAllTables();
                renderSupplierTable();
                switchDashboardView('daily');
            }
        }
    }).catch(err => console.log("Background Sync Delayed"));
}      
            shopName = data.shopName || "My Shop"; waNumber = data.waNumber || "";
            localStorage.setItem(`pos_${shopId}_shopname`, shopName); localStorage.setItem(`pos_${shopId}_wanumber`, waNumber);
            localStorage.setItem(`pos_${shopId}_user_name`, data.ownerName || ""); localStorage.setItem(`pos_${shopId}_user_email`, data.email || "");
            if (data.profilePic && data.profilePic.startsWith('data:image')) localStorage.setItem(`pos_${shopId}_user_pic`, data.profilePic); 
            
            saveDataLocally(shopId); 
            finalizeUIRender();
        } else { finalizeUIRender(); }
    }).catch(() => finalizeUIRender());
}

function saveData() {
    if (!currentShopID) return;
    saveDataLocally(currentShopID);
    if (!currentShopID.startsWith("TRIAL-") && navigator.onLine && db) {
        db.collection('shops').doc(currentShopID).set({ 
            customers: customersDB, 
            products: productsDB, 
            sales: salesHistoryDB, 
            due_collections: dueCollectionHistoryDB, 
            expenses: expensesDB, 
            suppliers: suppliersDB,
            purchases: purchaseHistoryDB,
            shopName: shopName, 
            waNumber: waNumber, 
            lastSync: new Date().toLocaleString() 
        }, { merge: true }).catch(e => console.log("Cloud save delayed"));
    }
}

function saveDataLocally(shopId) {
    try {
        localStorage.setItem(`pos_${shopId}_customers`, encryptData(customersDB)); 
        localStorage.setItem(`pos_${shopId}_products`, encryptData(productsDB)); 
        localStorage.setItem(`pos_${shopId}_sales`, encryptData(salesHistoryDB)); 
        localStorage.setItem(`pos_${shopId}_due_collections`, encryptData(dueCollectionHistoryDB)); 
        localStorage.setItem(`pos_${shopId}_expenses`, encryptData(expensesDB));
        localStorage.setItem(`pos_${shopId}_suppliers`, JSON.stringify(suppliersDB));
        localStorage.setItem(`pos_${shopId}_purchases`, JSON.stringify(purchaseHistoryDB));
    } catch (e) { alert("মেমোরি ফুল! কিছু অপ্রয়োজনীয় ডাটা মুছুন।"); }
}

function finalizeUIRender() {
    applyShopBranding(); 
    applyGlobalBranding(); 
    renderAllTables(); 
    populateDropdowns(); 
    renderSalesHistory(); 
    updateCostUI(); 
    renderSupplierTable(); 
    initChart(); 
    switchDashboardView('daily'); 
    
    if (!document.querySelector('.page-section.active')) switchPage('dashboard'); 
    if (document.getElementById('profile') && document.getElementById('profile').classList.contains('active')) loadUserProfileData(); 
    
    let dashHeader = document.querySelector('#dashboard .header-bar'); 
    if (dashHeader && !document.getElementById('btn-print-dash')) { 
        dashHeader.classList.add('no-print'); 
        dashHeader.insertAdjacentHTML('afterbegin', `<button id="btn-print-dash" class="btn btn-success" style="box-shadow: 0 2px 5px rgba(16, 185, 129, 0.4);" onclick="printReport('dashboard')"><i class="fa-solid fa-print"></i> Print</button>`); 
    } 
}

// ============================================================================
// 5. SETTINGS, BRANDING & DYNAMIC MENU (MERGED)
// ============================================================================
function saveSettings() {
    if (!currentShopID) return alert("Please login first!");
    let settings = { 
        shopAddress: document.getElementById('setting-shop-address') ? document.getElementById('setting-shop-address').value : "", 
        phone2: document.getElementById('setting-phone2') ? document.getElementById('setting-phone2').value : "",
        currency: document.getElementById('setting-currency') ? document.getElementById('setting-currency').value : "৳", 
        taxPercent: document.getElementById('setting-tax-percent') ? document.getElementById('setting-tax-percent').value : "0", 
        invHeader: document.getElementById('setting-inv-header') ? document.getElementById('setting-inv-header').value : "", 
        invNote: document.getElementById('setting-inv-note') ? document.getElementById('setting-inv-note').value : "", 
        invFooter: document.getElementById('setting-inv-footer') ? document.getElementById('setting-inv-footer').value : "", 
        printSize: document.getElementById('setting-print-size') ? document.getElementById('setting-print-size').value : "thermal", 
        showDue: document.getElementById('setting-show-due') ? document.getElementById('setting-show-due').checked : false, 
        language: document.getElementById('setting-language') ? document.getElementById('setting-language').value : "bn",
        darkMode: document.getElementById('setting-dark-mode') ? document.getElementById('setting-dark-mode').checked : false,
        smsApi: document.getElementById('setting-sms-api') ? document.getElementById('setting-sms-api').value : "",
        autoSMS: document.getElementById('setting-auto-sms') ? document.getElementById('setting-auto-sms').checked : false,
        ownerPin: document.getElementById('setting-owner-pin') ? document.getElementById('setting-owner-pin').value : "1234",
        staffPin: document.getElementById('setting-staff-pin') ? document.getElementById('setting-staff-pin').value : "0000",
        enablePinLock: document.getElementById('setting-enable-pinlock') ? document.getElementById('setting-enable-pinlock').checked : false
    };
    
    localStorage.setItem(`pos_${currentShopID}_settings`, JSON.stringify(settings)); 
    if (db && navigator.onLine && !currentShopID.startsWith("TRIAL-")) {
        db.collection('shops').doc(currentShopID).set({ settings: settings }, { merge: true });
    }
    alert("✅ Settings Saved Successfully!");
}

function loadSettings() {
    let saved = localStorage.getItem(`pos_${currentShopID}_settings`);
    if (saved) { 
        let settings = JSON.parse(saved); 
        if (document.getElementById('setting-shop-address')) document.getElementById('setting-shop-address').value = settings.shopAddress || ""; 
        if (document.getElementById('setting-phone2')) document.getElementById('setting-phone2').value = settings.phone2 || ""; 
        if (document.getElementById('setting-currency')) document.getElementById('setting-currency').value = settings.currency || "৳"; 
        if (document.getElementById('setting-tax-percent')) document.getElementById('setting-tax-percent').value = settings.taxPercent || "0"; 
        if (document.getElementById('setting-inv-header')) document.getElementById('setting-inv-header').value = settings.invHeader || ""; 
        if (document.getElementById('setting-inv-note')) document.getElementById('setting-inv-note').value = settings.invNote || ""; 
        if (document.getElementById('setting-inv-footer')) document.getElementById('setting-inv-footer').value = settings.invFooter || ""; 
        if (document.getElementById('setting-print-size')) document.getElementById('setting-print-size').value = settings.printSize || "thermal"; 
        if (document.getElementById('setting-show-due')) document.getElementById('setting-show-due').checked = settings.showDue !== false; 
        if (document.getElementById('setting-language')) document.getElementById('setting-language').value = settings.language || "bn"; 
        if (document.getElementById('setting-sms-api')) document.getElementById('setting-sms-api').value = settings.smsApi || ""; 
        if (document.getElementById('setting-auto-sms')) document.getElementById('setting-auto-sms').checked = settings.autoSMS || false; 
        if (document.getElementById('setting-owner-pin')) document.getElementById('setting-owner-pin').value = settings.ownerPin || "1234";
        if (document.getElementById('setting-staff-pin')) document.getElementById('setting-staff-pin').value = settings.staffPin || "0000";
        if (document.getElementById('setting-enable-pinlock')) {
            document.getElementById('setting-enable-pinlock').checked = settings.enablePinLock || false;
        }

        if (document.getElementById('setting-dark-mode')) {
            document.getElementById('setting-dark-mode').checked = settings.darkMode;
            if (settings.darkMode) document.body.classList.add('dark-mode');
            else document.body.classList.remove('dark-mode');
        }
    }
}

// OMNI-SYNC: MENU LANGUAGE
const menuTranslations = {
    en: { dashboard: "Dashboard", sell: "Sell / Billing", sales: "Selling List", due: "Due List", cost: "Cost", customer: "Customers", supplier: "Supplier", product: "Products", analytics: "Analytics", settings: "Settings", profile: "Profile", lock: "Lock POS", logout: "Logout" },
    bn: { dashboard: "ড্যাশবোর্ড", sell: "সেল / বিলিং", sales: "বিক্রির তালিকা", due: "বাকি তালিকা", cost: "খরচের হিসাব", customer: "কাস্টমার লিস্ট", supplier: "মহাজনের খাতা", product: "প্রোডাক্ট স্টক", analytics: "অ্যানালিটিক্স", settings: "সেটিংস", profile: "প্রোফাইল", lock: "লক করুন", logout: "লগআউট" }
};

function setMenuDefaults(lang) {
    let t = menuTranslations[lang];
    document.getElementById('edit-menu-dashboard').value = t.dashboard;
    document.getElementById('edit-menu-sell').value = t.sell;
    document.getElementById('edit-menu-sales').value = t.sales;
    document.getElementById('edit-menu-due').value = t.due;
    document.getElementById('edit-menu-cost').value = t.cost;
    document.getElementById('edit-menu-customer').value = t.customer;
    document.getElementById('edit-menu-supplier').value = t.supplier;
    document.getElementById('edit-menu-product').value = t.product;
    alert(lang === 'en' ? "English selected! Click 'Save Custom Menu'." : "বাংলা নির্বাচিত হয়েছে! 'Save Custom Menu' বাটনে ক্লিক করুন।");
}

function saveCustomMenu() {
    let customMenu = {
        dashboard: document.getElementById('edit-menu-dashboard').value || "Dashboard",
        sell: document.getElementById('edit-menu-sell').value || "Sell / Billing",
        sales: document.getElementById('edit-menu-sales').value || "Selling List",
        due: document.getElementById('edit-menu-due').value || "Due List",
        cost: document.getElementById('edit-menu-cost').value || "Cost",
        customer: document.getElementById('edit-menu-customer').value || "Customers",
        supplier: document.getElementById('edit-menu-supplier').value || "Supplier",
        product: document.getElementById('edit-menu-product').value || "Products"
    };
    localStorage.setItem('omniCustomMenu', JSON.stringify(customMenu));
    applyCustomMenu(); 
    alert("🟢 Omni-Sync: Menu names updated successfully!");
}

function applyCustomMenu() {
    let savedMenu = JSON.parse(localStorage.getItem('omniCustomMenu'));
    if (!savedMenu) savedMenu = menuTranslations.en;

    if(document.getElementById('menu-txt-dashboard')) document.getElementById('menu-txt-dashboard').innerText = savedMenu.dashboard;
    if(document.getElementById('menu-txt-sell')) document.getElementById('menu-txt-sell').innerText = savedMenu.sell;
    if(document.getElementById('menu-txt-sales')) document.getElementById('menu-txt-sales').innerText = savedMenu.sales;
    if(document.getElementById('menu-txt-due')) document.getElementById('menu-txt-due').innerText = savedMenu.due;
    if(document.getElementById('menu-txt-cost')) document.getElementById('menu-txt-cost').innerText = savedMenu.cost;
    if(document.getElementById('menu-txt-customer')) document.getElementById('menu-txt-customer').innerText = savedMenu.customer;
    if(document.getElementById('menu-txt-supplier')) document.getElementById('menu-txt-supplier').innerText = savedMenu.supplier;
    if(document.getElementById('menu-txt-product')) document.getElementById('menu-txt-product').innerText = savedMenu.product;

    if(document.getElementById('edit-menu-dashboard')) document.getElementById('edit-menu-dashboard').value = savedMenu.dashboard;
    if(document.getElementById('edit-menu-sell')) document.getElementById('edit-menu-sell').value = savedMenu.sell;
    if(document.getElementById('edit-menu-sales')) document.getElementById('edit-menu-sales').value = savedMenu.sales;
    if(document.getElementById('edit-menu-due')) document.getElementById('edit-menu-due').value = savedMenu.due;
    if(document.getElementById('edit-menu-cost')) document.getElementById('edit-menu-cost').value = savedMenu.cost;
    if(document.getElementById('edit-menu-customer')) document.getElementById('edit-menu-customer').value = savedMenu.customer;
    if(document.getElementById('edit-menu-supplier')) document.getElementById('edit-menu-supplier').value = savedMenu.supplier;
    if(document.getElementById('edit-menu-product')) document.getElementById('edit-menu-product').value = savedMenu.product;
}

// ============================================================================
// 6. PERMANENT PASSWORD MANAGEMENT
// ============================================================================
function changeAdminPassword() {
    let currentAdminPass = localStorage.getItem('masterAdminPass') || 'admin123'; 
    let oldPass = prompt("বর্তমান অ্যাডমিন পাসওয়ার্ড দিন:");
    if (oldPass === null) return; 

    if (oldPass !== currentAdminPass) return alert("❌ বর্তমান পাসওয়ার্ড ভুল হয়েছে!");

    let newPass = prompt("নতুন অ্যাডমিন পাসওয়ার্ড দিন (অন্তত ৪ অক্ষর):");
    if (newPass && newPass.trim().length >= 4) {
        localStorage.setItem('masterAdminPass', newPass.trim());
        alert("🟢 Omni-Sync: সুপার অ্যাডমিন পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে!");
    } else { alert("❌ নতুন পাসওয়ার্ড অন্তত ৪ অক্ষরের হতে হবে!"); }
}

function changeUserPassword() {
    let currentShopPass = localStorage.getItem('shopLoginPass') || '123456'; 
    let oldPass = prompt("আপনার বর্তমান লগইন পাসওয়ার্ড দিন:");
    if (oldPass === null) return; 

    if (oldPass !== currentShopPass) return alert("❌ বর্তমান পাসওয়ার্ড ভুল হয়েছে!");

    let newPass = prompt("নতুন লগইন পাসওয়ার্ড দিন (অন্তত ৪ অক্ষর):");
    if (newPass && newPass.trim().length >= 4) {
        localStorage.setItem('shopLoginPass', newPass.trim());
        alert("🟢 Omni-Sync: দোকানের লগইন পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে!\nপরবর্তী লগইনে এই নতুন পাসওয়ার্ডটি ব্যবহার করুন।");
    } else { alert("❌ পাসওয়ার্ড অন্তত ৪ অক্ষরের হতে হবে!"); }
}
// ============================================================================
// 7. STAFF ROLE & PIN LOCK SYSTEM
// ============================================================================
function initRoleSystem() {
    let settings = JSON.parse(localStorage.getItem(`pos_${currentShopID}_settings`) || "{}");
    let isLockEnabled = settings.enablePinLock || false;
    currentRole = isLockEnabled ? 'staff' : 'owner';
    applyRoleSystem();
}

function openPinModal() {
    document.getElementById('auth-pin-input').value = '';
    document.getElementById('pinModal').classList.remove('hidden');
    document.getElementById('auth-pin-input').focus();
}

function verifyRolePin() {
    let pin = document.getElementById('auth-pin-input').value;
    let settings = JSON.parse(localStorage.getItem(`pos_${currentShopID}_settings`) || "{}");
    let ownerPin = settings.ownerPin || "1234";
    let staffPin = settings.staffPin || "0000";

    if (pin === ownerPin) {
        currentRole = 'owner';
        applyRoleSystem();
        document.getElementById('pinModal').classList.add('hidden');
        alert("✅ Owner Access Granted!");
    } else if (pin === staffPin) {
        currentRole = 'staff';
        applyRoleSystem();
        document.getElementById('pinModal').classList.add('hidden');
        alert("👤 Switched to Staff Mode!");
    } else {
        alert("❌ ভুল পিন! আবার চেষ্টা করুন।");
    }
}

function applyRoleSystem() {
    let roleText = document.getElementById('role-display-text');
    let icon = document.querySelector('#nav-role i');
    let adminElements = document.querySelectorAll('.admin-only');
    let profitCards = document.querySelectorAll('.profit-card'); 
    
    if (currentRole === 'staff') {
        document.body.classList.add('staff-mode');
        if(roleText) roleText.innerHTML = 'Staff Mode <span style="font-size:10px; color:#ef4444;">(Restricted)</span>';
        if(icon) icon.className = 'fa-solid fa-lock';
        
        adminElements.forEach(el => el.style.display = 'none');
        profitCards.forEach(card => card.style.display = 'none'); 
        
        document.querySelectorAll('.btn-danger').forEach(btn => {
           if(btn.innerText.includes('Delete') || btn.innerText.includes('Recycle') || btn.innerText.includes('Wipe')) {
               btn.style.display = 'none';
           }
        });

        let restrictedPages = ['settings', 'analytics', 'cost'];
        restrictedPages.forEach(p => {
            let sec = document.getElementById(p);
            if(sec && sec.classList.contains('active')) switchPage('dashboard');
        });
        
    } else {
        document.body.classList.remove('staff-mode');
        if(roleText) roleText.innerHTML = 'Owner Mode <span style="font-size:10px; color:#10b981;">(Unlocked)</span>';
        if(icon) icon.className = 'fa-solid fa-lock-open';
        
        adminElements.forEach(el => el.style.display = '');
        profitCards.forEach(card => card.style.display = ''); 
        document.querySelectorAll('.btn-danger').forEach(btn => btn.style.display = '');
    }
}

function verifyPin() {
    let pin = document.getElementById('login-pin-input').value;
    let settings = JSON.parse(localStorage.getItem(`pos_${currentShopID}_settings`) || "{}");
    let ownerPin = settings.ownerPin || "1234";
    let staffPin = settings.staffPin || "0000";

    if (pin === ownerPin) {
        currentRole = 'owner';
        document.getElementById('pin-lock-screen').style.display = 'none';
        applyRoleSystem();
    } else if (pin === staffPin) {
        currentRole = 'staff';
        document.getElementById('pin-lock-screen').style.display = 'none';
        applyRoleSystem();
    } else {
        alert("❌ ভুল পিন!");
    }
    document.getElementById('login-pin-input').value = '';
}

function lockApp() {
    document.getElementById('pin-lock-screen').style.display = 'flex';
    document.getElementById('login-pin-input').focus();
}

// ============================================================================
// 8. DASHBOARD & ADVANCED ANALYTICS (OMNI-SYNC)
// ============================================================================
function switchDashboardView(viewMode) { 
    let now = new Date(); 
    let startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    let startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    let tSell = 0, tPaid = 0, tDueCol = 0, tCost = 0, countBills = 0; 
    let mSell = 0, mCost = 0; 
    let tProfit = 0, mProfit = 0;

    let cusData = {};
    customersDB.forEach(c => { cusData[c.name] = { invoices: [], payments: [], currentDue: c.due }; });

    salesHistoryDB.forEach(s => {
        let tBuy = 0;
        if(s.items) s.items.forEach(i => tBuy += (i.qty * (i.buyPrice || 0)));
        
        let actualSell = s.total - (s.pDue || 0); 
        if(actualSell < 0) actualSell = 0;
        let actualProf = actualSell - tBuy; 
        if(actualProf < 0) actualProf = 0;
        s.profit = actualProf;

        let sTime = s.rawDate || new Date(s.date).getTime();
        if(!cusData[s.customer]) cusData[s.customer] = {invoices:[], payments:[], currentDue:0};
        
        cusData[s.customer].invoices.push({ time: sTime, total: actualSell, profit: actualProf });
        
        if (s.paid > 0) {
            cusData[s.customer].payments.push({ time: sTime, amount: s.paid });
            if (sTime >= startOfToday) tPaid += s.paid;
        }
        
        if (sTime >= startOfToday) { tSell += actualSell; countBills++; }
        if (sTime >= startOfMonth) mSell += actualSell;
    });

    dueCollectionHistoryDB.forEach(c => {
        let cTime = c.rawDate || new Date(c.date).getTime();
        if(!cusData[c.customer]) cusData[c.customer] = {invoices:[], payments:[], currentDue:0};
        cusData[c.customer].payments.push({ time: cTime, amount: c.amount });
        if (cTime >= startOfToday) tDueCol += c.amount;
    });

    for (let cus in cusData) {
        let data = cusData[cus];
        data.invoices.sort((a,b) => a.time - b.time);
        data.payments.sort((a,b) => a.time - b.time);

        let totalInv = data.invoices.reduce((sum, inv) => sum + inv.total, 0);
        let totalPay = data.payments.reduce((sum, p) => sum + p.amount, 0);
        let openingDue = data.currentDue - totalInv + totalPay;
        if (openingDue < 0) openingDue = 0; 

        let invIndex = 0;
        let remainingOpeningDue = openingDue;

        data.payments.forEach(pay => {
            let pAmount = pay.amount;
            if (remainingOpeningDue > 0) {
                let clearAmt = Math.min(pAmount, remainingOpeningDue);
                remainingOpeningDue -= clearAmt;
                pAmount -= clearAmt;
            }

            while (pAmount > 0 && invIndex < data.invoices.length) {
                let inv = data.invoices[invIndex];
                let invPending = inv.total - (inv.cleared || 0);
                if (invPending <= 0) { invIndex++; continue; }

                let clearAmt = Math.min(pAmount, invPending);
                let ratio = (clearAmt / inv.total);
                let realizedProf = inv.profit * ratio;

                inv.cleared = (inv.cleared || 0) + clearAmt;
                pAmount -= clearAmt;

                if (pay.time >= startOfToday) tProfit += realizedProf;
                if (pay.time >= startOfMonth) mProfit += realizedProf;
                if (inv.cleared >= inv.total) invIndex++;
            }
        });
    }

    expensesDB.forEach(exp => { 
        let ed = exp.rawDate ? new Date(exp.rawDate) : new Date(exp.date); 
        if (ed.getMonth() === now.getMonth() && ed.getFullYear() === now.getFullYear()) mCost += exp.amount; 
        if (ed.toDateString() === now.toDateString()) tCost += exp.amount; 
    }); 

    let totalMarketDue = customersDB.reduce((sum, cus) => sum + cus.due, 0); 
    let tNetProfit = tProfit - tCost; 
    let mNetProfit = mProfit - mCost; 
    let passedDaysInMonth = now.getDate() || 1; 
    let avgDailyProfit = mNetProfit / passedDaysInMonth; 

    if (document.getElementById('dash-today-profit')) document.getElementById('dash-today-profit').innerText = `৳ ${tProfit.toFixed(2)}`; 
    if (document.getElementById('dash-today-net-profit')) document.getElementById('dash-today-net-profit').innerText = `৳ ${tNetProfit.toFixed(2)}`; 
    if (document.getElementById('dash-today-sell')) document.getElementById('dash-today-sell').innerText = `৳ ${tSell.toFixed(2)}`; 
    if (document.getElementById('dash-today-cost')) document.getElementById('dash-today-cost').innerText = `৳ ${tCost.toFixed(2)}`; 
    if (document.getElementById('dash-today-due-col')) document.getElementById('dash-today-due-col').innerText = `৳ ${tDueCol.toFixed(2)}`; 
    if (document.getElementById('dash-today-cash')) document.getElementById('dash-today-cash').innerText = `৳ ${((tPaid + tDueCol) - tCost).toFixed(2)}`; 
    if (document.getElementById('dash-today-bills')) document.getElementById('dash-today-bills').innerText = `${countBills} টি`; 
    
    if (document.getElementById('dash-month-sell')) document.getElementById('dash-month-sell').innerText = `৳ ${mSell.toFixed(2)}`; 
    if (document.getElementById('dash-month-profit')) document.getElementById('dash-month-profit').innerText = `৳ ${mProfit.toFixed(2)}`; 
    if (document.getElementById('dash-month-cost')) document.getElementById('dash-month-cost').innerText = `৳ ${mCost.toFixed(2)}`; 
    if (document.getElementById('dash-month-net-profit')) document.getElementById('dash-month-net-profit').innerText = `৳ ${mNetProfit.toFixed(2)}`; 
    if (document.getElementById('dash-month-avg-profit')) document.getElementById('dash-month-avg-profit').innerText = `৳ ${avgDailyProfit.toFixed(2)}`;
    if (document.getElementById('dash-total-due')) document.getElementById('dash-total-due').innerHTML = `৳ ${totalMarketDue.toFixed(2)}`; 
    
    // Low Stock Alert
    let settingsObj = JSON.parse(localStorage.getItem(`pos_${currentShopID}_settings`) || "{}");
    let lowLimit = parseInt(settingsObj.lowStockLimit) || 5;
    let lowStockItems = productsDB.filter(p => p.stock <= lowLimit && !p.isCombo);
    let alertDiv = document.getElementById('dashboard-alerts');
    if (alertDiv) {
        if (lowStockItems.length > 0) {
            alertDiv.innerHTML = `<div style="background: #fee2e2; border-left: 4px solid #ef4444; color: #991b1b; padding: 12px 15px; border-radius: 6px; font-weight: bold; display: flex; justify-content: space-between; align-items: center; margin-top: 15px;">
                <span><i class="fa-solid fa-triangle-exclamation"></i> Alert: আপনার ${lowStockItems.length} টি প্রোডাক্টের স্টক শেষ বা শেষের দিকে!</span>
                <button onclick="switchPage('product'); filterLowStock();" style="background: #ef4444; color: #fff; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-weight: bold;">View Items</button>
            </div>`;
        } else { alertDiv.innerHTML = ''; }
    }
    
    updateChartData(); 
    generateAIAdvice();
}

function initChart() { 
    const ctx1 = document.getElementById('myChart'); if (!ctx1) return; 
    if (salesChart) salesChart.destroy(); 
    let config = { type: 'line', data: { labels: ['6 Days Ago','5 Days Ago','4 Days Ago','3 Days Ago','2 Days Ago','Yesterday','Today'], datasets: [{ label: 'Sales Trend (৳)', data: [0,0,0,0,0,0,0], borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.2)', borderWidth: 2, fill: true, tension: 0.4 }] }, options: { responsive: true, maintainAspectRatio: false } }; 
    if (typeof Chart !== 'undefined') salesChart = new Chart(ctx1, config); 
}

function updateChartData() { 
    if (!salesChart) return; 
    let dayTotals = [0,0,0,0,0,0,0]; let labels = []; 
    for (let i = 6; i >= 0; i--) { 
        let d = new Date(); d.setDate(d.getDate() - i); 
        labels.push(i === 0 ? 'Today' : i === 1 ? 'Yesterday' : d.toLocaleDateString('en-US', {weekday:'short'})); 
        salesHistoryDB.forEach(s => { 
            let sd = new Date(s.rawDate || s.date); 
            if (sd.toDateString() === d.toDateString()) dayTotals[6-i] += s.total; 
        }); 
    } 
    salesChart.data.labels = labels; 
    salesChart.data.datasets[0].data = dayTotals; 
    salesChart.update(); 
}

function generateAIAdvice() {
    const textElem = document.getElementById('ai-advisor-text');
    if (!textElem) return;
    
    let adviceList = [];
    let lowStockCount = productsDB.filter(p => !p.isCombo && p.stock <= 5).length;
    if (lowStockCount > 0) adviceList.push(`আপনার <b>${lowStockCount}টি</b> প্রোডাক্টের স্টক শেষের দিকে। দ্রুত স্টক আপডেট করুন!`);
    
    let totalDue = customersDB.reduce((sum, cus) => sum + cus.due, 0);
    if (totalDue > 5000) adviceList.push(`মার্কেটে আপনার মোট বকেয়া <b>৳${totalDue.toFixed(2)}</b>। বকেয়া আদায়ে কাস্টমারদের WhatsApp-এ রিমাইন্ডার দিন।`);
    else if (totalDue > 0) adviceList.push(`আজ ডিউ লিস্ট (Due List) চেক করুন এবং বাকি আদায়ের চেষ্টা করুন। ক্যাশ ফ্লো ভালো থাকবে।`);
    
    let todaySellElem = document.getElementById('dash-today-sell');
    let todaySell = parseFloat(todaySellElem ? todaySellElem.innerText.replace('৳ ', '').replace(',', '') : 0);
    if (todaySell > 0) adviceList.push(`আজকের সেলস <b>৳${todaySell}</b>। বেশি বিক্রিত প্রোডাক্টগুলোর স্টক ঠিক রাখুন।`);
    else adviceList.push(`আজকের সেলস এখনও শুরু হয়নি। সোশ্যাল মিডিয়ায় আপনার শপের প্রোমোশন চালাতে পারেন!`);
    
    adviceList.push("পণ্যের 'শর্ট কি (Short Key)' ব্যবহার করলে বিলিং আরও দ্রুত করা যায়।");
    adviceList.push("নিয়মিত ডাটাবেস ব্যাকআপ (Download Full Backup) নিয়ে রাখা একটি ভালো অভ্যাস।");
    
    let randomAdvice = adviceList[Math.floor(Math.random() * adviceList.length)];
    textElem.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> এআই এনালাইজ করছে...`;
    setTimeout(() => { textElem.innerHTML = randomAdvice; }, 1000); 
}

function renderFullAnalytics() { 
    if (document.getElementById('stat-tot-prod')) document.getElementById('stat-tot-prod').innerText = productsDB.length; 
    if (document.getElementById('stat-tot-cus')) document.getElementById('stat-tot-cus').innerText = customersDB.length; 
    let totDue = customersDB.reduce((sum, cus) => sum + cus.due, 0); 
    if (document.getElementById('stat-tot-due')) document.getElementById('stat-tot-due').innerText = `৳ ${totDue.toFixed(2)}`; 
    
    let totSale = 0;
    salesHistoryDB.forEach(sale => {
        let cTot = 0;
        if(sale.items) sale.items.forEach(i => { cTot += (i.qty * i.price); });
        let actualSell = cTot - (sale.discount || 0);
        if(actualSell > 0) totSale += actualSell;
    });
    if (document.getElementById('stat-tot-sale')) document.getElementById('stat-tot-sale').innerText = `৳ ${totSale.toFixed(2)}`; 
    
    let totalInvestment = productsDB.reduce((sum, p) => sum + (p.buy * (p.stock > 0 ? p.stock : 0)), 0); 
    if (document.getElementById('stat-tot-invest')) document.getElementById('stat-tot-invest').innerText = `৳ ${totalInvestment.toFixed(2)}`; 
    
    let trendBox = document.getElementById('price-trend-dashboard'); 
    if (trendBox) { 
        let trendHtml = ''; let changedProducts = productsDB.filter(p => p.priceTrend === 'up' || p.priceTrend === 'down'); 
        if (changedProducts.length === 0) { 
            trendBox.innerHTML = '<p style="color:#000; font-weight:bold; text-align:center; padding: 15px 0;">কোনো পরিবর্তন হয়নি।</p>'; 
        } else { 
            changedProducts.forEach(p => { 
                let trendIcon = p.priceTrend === 'up' ? '📈 Barse' : '📉 Komse'; 
                let trendColor = p.priceTrend === 'up' ? '#dc2626' : '#059669'; 
                trendHtml += `<div style="display:flex; justify-content:space-between; align-items:center; padding:10px 0; border-bottom:1px solid #cbd5e1;"><div style="font-weight:bold; color:#000; font-size: 15px;">${p.name}</div><div style="color:${trendColor}; font-weight:bold; padding:5px 10px; border: 1px solid ${trendColor}; border-radius:6px; font-size:14px;">${trendIcon} (৳${p.trendDiff.toFixed(2)})</div></div>`; 
            }); 
            trendBox.innerHTML = trendHtml; 
        } 
    } 
    updateAdvChart(); renderHistoricalReport(); renderProductAnalytics();
}

function updateAdvChart() { 
    let ctx = document.getElementById('advancedAnalyticsChart'); 
    if (!ctx || typeof Chart === 'undefined') return; 
    let salesData = new Array(12).fill(0); let profitData = new Array(12).fill(0); let costData = new Array(12).fill(0); 
    let currentYear = new Date().getFullYear(); 

    salesHistoryDB.forEach(s => {
        let tBuy = 0; if(s.items) s.items.forEach(i => tBuy += (i.qty * (i.buyPrice || 0)));
        let actualSell = s.total - (s.pDue || 0); if(actualSell < 0) actualSell = 0;
        let actualProf = actualSell - tBuy; if(actualProf < 0) actualProf = 0;
        let d = new Date(s.rawDate || s.date);
        if (d.getFullYear() === currentYear) { salesData[d.getMonth()] += actualSell; profitData[d.getMonth()] += actualProf; }
    });

    expensesDB.forEach(e => { 
        let d = new Date(e.rawDate || e.date); 
        if (d.getFullYear() === currentYear) costData[d.getMonth()] += e.amount; 
    }); 
    
    if (advAnalyticsChart) advAnalyticsChart.destroy(); 
    advAnalyticsChart = new Chart(ctx, { 
        type: 'line', 
        data: { 
            labels: ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'], 
            datasets: [
                { label: 'Sales (৳)', data: salesData, borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.1)', fill: true, tension: 0.3 }, 
                { label: 'Profit (৳)', data: profitData, borderColor: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.1)', fill: true, tension: 0.3 }, 
                { label: 'Cost (৳)', data: costData, borderColor: '#ef4444', backgroundColor: 'rgba(239, 68, 68, 0.1)', fill: true, tension: 0.3 }
            ] 
        }, options: { responsive: true, maintainAspectRatio: false } 
    }); 
}

function renderHistoricalReport() { 
    let filterElem = document.getElementById('history-filter-type'); 
    const filterType = filterElem ? filterElem.value : 'monthly'; 
    const tbody = document.getElementById('historical-report-body'); 
    if (!tbody) return; 

    let reportData = {}; 
    const getFormatKey = (dateStr, rawDate) => { 
        let d = rawDate ? new Date(rawDate) : new Date(dateStr); 
        if (filterType === 'daily') return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }); 
        if (filterType === 'monthly') return d.toLocaleString('en-US', { month: 'short', year: 'numeric' }); 
        if (filterType === 'yearly') return d.getFullYear().toString(); 
        return d.toLocaleDateString('en-US'); 
    }; 
    const initOrAdd = (key) => { if (!reportData[key]) reportData[key] = { sell: 0, cost: 0, newDue: 0, dueCol: 0, profit: 0, timestamp: 0 }; }; 

    salesHistoryDB.forEach(s => {
        let tBuy = 0; if(s.items) s.items.forEach(i => tBuy += (i.qty * (i.buyPrice || 0)));
        let actualSell = s.total - (s.pDue || 0); if(actualSell < 0) actualSell = 0;
        let actualProf = actualSell - tBuy; if(actualProf < 0) actualProf = 0;
        let key = getFormatKey(s.date, s.rawDate);
        initOrAdd(key);
        reportData[key].sell += actualSell; reportData[key].profit += actualProf; reportData[key].newDue += (s.due || 0);
        reportData[key].timestamp = Math.max(reportData[key].timestamp, s.rawDate || new Date(s.date).getTime());
    });

    dueCollectionHistoryDB.forEach(c => {
        let key = getFormatKey(c.date, c.rawDate); initOrAdd(key);
        reportData[key].dueCol += c.amount; reportData[key].timestamp = Math.max(reportData[key].timestamp, c.rawDate || new Date(c.date).getTime());
    });

    expensesDB.forEach(e => { 
        let key = getFormatKey(e.date, e.rawDate); initOrAdd(key); 
        reportData[key].cost += e.amount; reportData[key].timestamp = Math.max(reportData[key].timestamp, (e.rawDate || new Date(e.date).getTime())); 
    }); 

    let reportArray = Object.keys(reportData).map(k => ({ label: k, ...reportData[k] })).sort((a, b) => b.timestamp - a.timestamp); 
    tbody.innerHTML = ''; 
    
    if (reportArray.length === 0) { tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 15px; color: #000; font-weight:bold;">কোনো ডাটা নেই!</td></tr>'; return; } 
    reportArray.forEach(item => { 
        let netProfit = item.profit - item.cost; let profitColor = netProfit >= 0 ? '#059669' : '#dc2626'; 
        tbody.innerHTML += `<tr style="border-bottom: 1px solid #cbd5e1;"><td style="color:#000; font-weight:bold;">${item.label}</td><td style="color:#3b82f6; font-weight:bold;">৳ ${item.sell.toFixed(2)}</td><td style="color:#dc2626; font-weight:bold;">৳ ${item.cost.toFixed(2)}</td><td style="color:#f59e0b; font-weight:bold;">৳ ${item.newDue.toFixed(2)}</td><td style="color:#059669; font-weight:bold;">৳ ${item.dueCol.toFixed(2)}</td><td style="color:${profitColor}; font-weight:bold; background: #f8fafc;">৳ ${netProfit.toFixed(2)}</td></tr>`; 
    }); 
}

function renderProductAnalytics() {
    let filter = document.getElementById('product-analytics-filter');
    let filterValue = filter ? filter.value : 'month';
    let productStats = {}; 
    let now = new Date(); let todayStr = now.toLocaleDateString();
    let currentMonth = now.getMonth(); let currentYear = now.getFullYear();

    salesHistoryDB.forEach(sale => {
        let saleDate = new Date(sale.date); let isMatch = false;
        if (filterValue === 'all') isMatch = true;
        else if (filterValue === 'today' && saleDate.toLocaleDateString() === todayStr) isMatch = true;
        else if (filterValue === 'month' && saleDate.getMonth() === currentMonth && saleDate.getFullYear() === currentYear) isMatch = true;
        else if (filterValue === 'year' && saleDate.getFullYear() === currentYear) isMatch = true;

        if (isMatch && sale.items && sale.items.length > 0) {
            sale.items.forEach(item => {
                if (!productStats[item.name]) productStats[item.name] = { qty: 0, revenue: 0, profit: 0 };
                let qtySold = Number(item.qty) || 0; let sellTotal = Number(item.total || (item.qty * item.price)) || 0;
                let buyPrice = Number(item.buyPrice) || 0;
                let profit = (Number(item.price) - buyPrice) * qtySold;
                productStats[item.name].qty += qtySold; productStats[item.name].revenue += sellTotal; productStats[item.name].profit += profit;
            });
        }
    });

    let sortedProducts = Object.keys(productStats).map(name => ({ name: name, ...productStats[name] })).sort((a, b) => b.qty - a.qty);
    let tbody = document.getElementById('product-analytics-body');
    if(tbody) {
        tbody.innerHTML = '';
        if(sortedProducts.length === 0) { tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color: #ef4444;">এই সময়ে কোনো প্রোডাক্ট সেল হয়নি!</td></tr>`; return; }
        sortedProducts.forEach(prod => {
            tbody.innerHTML += `<tr style="border-bottom: 1px solid #e2e8f0;"><td style="font-weight:bold; color: #1e293b;">${prod.name}</td><td style="text-align: center; color:#3b82f6; font-weight:900; font-size: 15px;">${prod.qty} পিস</td><td style="text-align: right; color:#f59e0b; font-weight:bold;">৳ ${prod.revenue.toFixed(2)}</td><td style="text-align: right; color:#10b981; font-weight:900;">৳ ${prod.profit.toFixed(2)}</td></tr>`;
        });
    }
}

// ============================================================================
// 9. PRODUCTS, CUSTOMERS & COMBO LOGIC (CRUD)
// ============================================================================
function openProductModal() { 
    document.getElementById('editProdIndex').value = "-1"; 
    document.getElementById('product-modal-title').innerHTML = '<i class="fa-solid fa-box-open"></i> Add Product'; 
    if (document.getElementById('newProdShortKey')) document.getElementById('newProdShortKey').value = '';
    document.getElementById('newProdName').value = ''; 
    document.getElementById('newBuyPrice').value = ''; 
    document.getElementById('newSellPrice').value = ''; 
    document.getElementById('newStock').value = ''; 
    if (document.getElementById('newProdUnit')) document.getElementById('newProdUnit').value = 'Pcs'; 
    document.getElementById('img-preview').src = "https://via.placeholder.com/100?text=Upload"; 
    document.getElementById('addProductModal').classList.remove('hidden'); 
    populateComboDropdown();
}

function editProduct(name) { 
    let p = productsDB.find(prod => prod.name === name); if (!p) return; 
    document.getElementById('editProdIndex').value = name; 
    if (document.getElementById('newProdShortKey')) document.getElementById('newProdShortKey').value = p.shortKey || '';
    document.getElementById('newProdName').value = p.name; 
    document.getElementById('newBuyPrice').value = p.buy; 
    document.getElementById('newSellPrice').value = p.sell; 
    document.getElementById('newStock').value = p.stock; 
    if (document.getElementById('newProdUnit')) document.getElementById('newProdUnit').value = p.unit || 'Pcs'; 
    document.getElementById('img-preview').src = p.img && p.img.length > 50 ? p.img : "https://via.placeholder.com/100?text=Upload"; 
    document.getElementById('addProductModal').classList.remove('hidden'); 
}

function saveNewProduct() { 
    const shortKey = sanitizeInput(document.getElementById('newProdShortKey') ? document.getElementById('newProdShortKey').value.trim() : '');
    const name = sanitizeInput(document.getElementById('newProdName').value.trim()); 
    const buy = parseFloat(document.getElementById('newBuyPrice').value) || 0; 
    const sell = parseFloat(document.getElementById('newSellPrice').value) || 0; 
    const stock = parseFloat(document.getElementById('newStock').value); 
    const unit = document.getElementById('newProdUnit') ? document.getElementById('newProdUnit').value : 'Pcs'; 
    let imgData = document.getElementById('img-preview').src; 
    if (imgData.includes('via.placeholder.com')) imgData = ""; 
    
    if (!name || isNaN(stock) || isNaN(sell)) return alert("সব তথ্য দিন!"); 
    let barcode = Math.floor(10000000 + Math.random() * 90000000).toString(); 
    
    let editNameRef = document.getElementById('editProdIndex').value; 
    if (editNameRef === "-1" && !checkUsageLimit('product')) { document.getElementById('addProductModal').classList.add('hidden'); return showSubscriptionPlans(); }
    
    if (editNameRef !== "-1") { 
        let p = productsDB.find(prod => prod.name === editNameRef); 
        if (p) { p.shortKey = shortKey; p.name = name; p.buy = buy; p.sell = sell; p.stock = stock; p.unit = unit; p.img = imgData; } 
    } else { 
        productsDB.push({ name, shortKey, barcode, stock, buy, sell, unit: unit, img: imgData, isTop: false, isCombo: false, linkedProducts: [] }); 
    } 
    saveData(); document.getElementById('addProductModal').classList.add('hidden'); renderAllTables(); populateDropdowns(); 
}

function populateComboDropdown() {
    let selectElem = document.getElementById('linkProdItems'); if (!selectElem) return; selectElem.innerHTML = '';
    productsDB.filter(p => !p.isCombo).forEach(p => {
        let opt = document.createElement('option'); opt.value = p.name; opt.text = `${p.name} (Stock: ${p.stock})`; selectElem.appendChild(opt);
    });
}

function saveLinkedProduct() {
    const name = sanitizeInput(document.getElementById('linkProdName').value.trim());
    const shortKey = sanitizeInput(document.getElementById('linkProdShortKey').value.trim());
    const sell = parseFloat(document.getElementById('linkSellPrice').value) || 0;
    let imgData = document.getElementById('link-img-preview').src; if (imgData.includes('via.placeholder.com')) imgData = "";
    
    let selectElem = document.getElementById('linkProdItems'); let linkedProducts = [];
    for(let opt of selectElem.options) { if(opt.selected) linkedProducts.push(opt.value); }

    if (!name || isNaN(sell) || linkedProducts.length === 0) return alert("নাম, দাম এবং অন্তত ১টি লিংক প্রোডাক্ট সিলেক্ট করুন!");

    let buyCost = 0;
    linkedProducts.forEach(lpName => { let p = productsDB.find(x => x.name === lpName); if(p) buyCost += parseFloat(p.buy || 0); });

    productsDB.push({ name: name, shortKey: shortKey, barcode: Math.floor(10000000 + Math.random() * 90000000).toString(), stock: 'Combo', buy: buyCost, sell: sell, unit: 'Pair', img: imgData, isCombo: true, linkedProducts: linkedProducts });
    saveData(); document.getElementById('linkProductModal').classList.add('hidden'); renderAllTables(); populateDropdowns();
}

function deleteProduct(name) { if (confirm("প্রোডাক্ট ডিলিট করবেন?")) { productsDB = productsDB.filter(p => p.name !== name); saveData(); renderAllTables(); populateDropdowns(); } }

function openCustomerModal() { document.getElementById('editCusIndex').value = "-1"; document.getElementById('cus-modal-title').innerText = "Add New Customer"; document.getElementById('newCusName').value = ''; document.getElementById('newCusPhone').value = ''; document.getElementById('newCusDue').value = '0'; document.getElementById('cus-img-preview').src = "https://via.placeholder.com/80?text=User"; document.getElementById('addCustomerModal').classList.remove('hidden'); }
function editCustomer(name) { let c = customersDB.find(cus => cus.name === name); if (!c) return; document.getElementById('editCusIndex').value = name; document.getElementById('cus-modal-title').innerText = "Edit: " + name; document.getElementById('newCusName').value = c.name; document.getElementById('newCusPhone').value = c.phone; document.getElementById('newCusDue').value = c.due; document.getElementById('cus-img-preview').src = c.img && c.img.length > 50 ? c.img : "https://via.placeholder.com/80?text=User"; document.getElementById('addCustomerModal').classList.remove('hidden'); }
function saveNewCustomer() { const name = sanitizeInput(document.getElementById('newCusName').value.trim()); const phone = sanitizeInput(document.getElementById('newCusPhone').value.trim()); const due = parseFloat(document.getElementById('newCusDue').value) || 0; let imgData = document.getElementById('cus-img-preview').src; if (imgData.includes('via.placeholder.com')) imgData = ""; if (!name || !phone) return alert("নাম ও ফোন দিন!"); let editIdx = document.getElementById('editCusIndex').value; if (editIdx !== "-1") { let c = customersDB.find(cus => cus.name === editIdx); if (c) { c.name = name; c.phone = phone; c.due = due; c.img = imgData; } } else { if (customersDB.find(c => c.name.toLowerCase() === name.toLowerCase())) return alert("এই নামে অলরেডি কাস্টমার আছে!"); customersDB.push({ name, phone, category: "Normal", due, limit: 5000, img: imgData }); } saveData(); document.getElementById('addCustomerModal').classList.add('hidden'); renderAllTables(); populateDropdowns(); }
function deleteCustomer(name) { if (confirm("কাস্টমার ডিলিট করবেন?")) { customersDB = customersDB.filter(c => c.name !== name); saveData(); renderAllTables(); populateDropdowns(); } }

function bulkPriceUpdate() {
    if (productsDB.length === 0) return alert("স্টকে কোনো প্রোডাক্ট নেই!");
    let choice = prompt("সব প্রোডাক্টের দাম একসাথে পরিবর্তন করতে চান?\n1 = নির্দিষ্ট টাকা বাড়াতে (+)\n2 = নির্দিষ্ট টাকা কমাতে (-)\n3 = শতকরা (%) বাড়াতে\n4 = শতকরা (%) কমাতে\n\nঅপশন নম্বর লিখুন (1, 2, 3 অথবা 4):");
    if (!choice || !['1', '2', '3', '4'].includes(choice)) return;
    let amount = parseFloat(prompt("পরিমাণ বা ভ্যালু দিন (যেমন: 10):"));
    if (isNaN(amount) || amount <= 0) return alert("সঠিক সংখ্যা দিন!");
    if (confirm("আপনি কি নিশ্চিত? এটি আপনার স্টকের সব প্রোডাক্টের বিক্রয়মূল্য একসাথে পরিবর্তন করবে!")) {
        productsDB.forEach(p => {
            if (choice === '1') p.sell += amount;
            else if (choice === '2') p.sell = Math.max(0, p.sell - amount);
            else if (choice === '3') p.sell += (p.sell * amount / 100);
            else if (choice === '4') p.sell = Math.max(0, p.sell - (p.sell * amount / 100));
            p.sell = Math.round(p.sell * 100) / 100;
        });
        saveData(); renderAllTables(); populateDropdowns(); alert("✅ সব প্রোডাক্টের দাম আপডেট হয়েছে!");
    }
}

function quickStockUpdate(name) { let p = productsDB.find(prod => prod.name === name); if (!p || p.isCombo) return; let addStockStr = prompt(`'${name}' এর বর্তমান স্টক: ${p.stock} ${p.unit||'Pcs'}\nনতুন কত পিস মাল যোগ করবেন?`); if (!addStockStr) return; let addStock = parseFloat(addStockStr); if (!isNaN(addStock) && addStock > 0) { p.stock += addStock; saveData(); renderAllTables(); populateDropdowns(); } }
function quickPriceUpdate(name) { let p = productsDB.find(prod => prod.name === name); if (!p) return; let newBuyStr = prompt(`'${name}' এর বর্তমান কেনা দাম: ৳${p.buy}\nনতুন কেনা দাম কত?`, p.buy); if (!newBuyStr) return; let newBuyPrice = parseFloat(newBuyStr); if (!isNaN(newBuyPrice) && newBuyPrice >= 0) { if (newBuyPrice > p.buy) { p.priceTrend = 'up'; p.trendDiff = newBuyPrice - p.buy; } else if (newBuyPrice < p.buy) { p.priceTrend = 'down'; p.trendDiff = p.buy - newBuyPrice; } else { p.priceTrend = 'same'; p.trendDiff = 0; } p.buy = newBuyPrice; saveData(); renderAllTables(); populateDropdowns(); renderFullAnalytics(); } }
function quickSellPriceUpdate(name) { let p = productsDB.find(prod => prod.name === name); if (!p) return; let newSellStr = prompt(`'${name}' এর বর্তমান বিক্রয়মূল্য: ৳${p.sell}\nনতুন বিক্রয়মূল্য কত?`, p.sell); if (!newSellStr) return; let newSellPrice = parseFloat(newSellStr); if (!isNaN(newSellPrice) && newSellPrice >= 0) { p.sell = newSellPrice; saveData(); renderAllTables(); populateDropdowns(); } }

// ============================================================================
// 10. SUPPLIER & PURCHASE LOGIC
// ============================================================================
function renderSupplierTable() {
    const tbody = document.getElementById('supplier-list-body'); if(!tbody) return; tbody.innerHTML = '';
    let totalDue = 0;
    suppliersDB.forEach((s, i) => {
        totalDue += s.due;
        tbody.innerHTML += `<tr><td style="color:#000;"><b>${s.name}</b></td><td style="color:#000; font-weight:bold;">${s.phone}</td><td style="color: #ef4444; font-weight: bold; font-size:16px;">৳ ${s.due.toFixed(2)}</td><td style="display:flex; gap:5px;" class="admin-only"><button class="btn btn-success btn-small" onclick="paySupplier(${i})" title="Pay Money"><i class="fa-solid fa-hand-holding-dollar"></i> Pay</button><button class="btn btn-primary btn-small" onclick="editSupplier(${i})"><i class="fa-solid fa-pen"></i></button><button class="btn btn-danger btn-small" onclick="deleteSupplier(${i})"><i class="fa-solid fa-trash"></i></button></td></tr>`;
    });
    let totalEl = document.getElementById('total-supplier-due'); if(totalEl) totalEl.innerText = `৳ ${totalDue.toFixed(2)}`;
    
    let supSelect = document.getElementById('purchase-supplier');
    if(supSelect) {
        supSelect.innerHTML = '<option value="">-- ডিলার বা কোম্পানি সিলেক্ট করুন --</option>';
        suppliersDB.forEach(s => { supSelect.innerHTML += `<option value="${s.name}">${s.name} (আগের বাকি: ৳${s.due.toFixed(2)})</option>`; });
    }
}

function openSupplierModal() { document.getElementById('edit-supplier-id').value = "-1"; document.getElementById('sup-name').value = ''; document.getElementById('sup-phone').value = ''; document.getElementById('sup-due').value = '0'; document.getElementById('supplierModal').classList.remove('hidden'); }
function saveSupplier() { let id = parseInt(document.getElementById('edit-supplier-id').value); let name = document.getElementById('sup-name').value.trim(); let phone = document.getElementById('sup-phone').value.trim(); let due = parseFloat(document.getElementById('sup-due').value) || 0; if(!name) return alert("ডিলারের নাম দিতে হবে!"); if(id === -1) suppliersDB.push({ name, phone, due }); else { suppliersDB[id].name = name; suppliersDB[id].phone = phone; suppliersDB[id].due = due; } saveData(); renderSupplierTable(); document.getElementById('supplierModal').classList.add('hidden'); }
function editSupplier(index) { let s = suppliersDB[index]; document.getElementById('edit-supplier-id').value = index; document.getElementById('sup-name').value = s.name; document.getElementById('sup-phone').value = s.phone; document.getElementById('sup-due').value = s.due; document.getElementById('supplierModal').classList.remove('hidden'); }
function deleteSupplier(index) { if(confirm("এই ডিলারকে ডিলিট করতে চান?")) { suppliersDB.splice(index, 1); saveData(); renderSupplierTable(); } }

function paySupplier(index) {
    let s = suppliersDB[index]; let amt = parseFloat(prompt(`${s.name} কে কত টাকা পেমেন্ট করবেন?\n(বর্তমান বাকি: ৳${s.due.toFixed(2)})`));
    if(amt && amt > 0) {
        s.due = Math.max(0, s.due - amt);
        expensesDB.unshift({ id: Date.now(), type: 'daily', cat: 'Supplier Pay: ' + s.name, amount: amt, date: new Date().toLocaleString('en-US'), rawDate: new Date().getTime() });
        saveData(); renderSupplierTable(); updateCostUI(); switchDashboardView('daily'); alert("✅ পেমেন্ট সফলভাবে জমা হয়েছে!");
    }
}

function openPurchaseModal() {
    purchaseCart = []; document.getElementById('purchase-paid').value = ''; document.getElementById('purchaseModal').classList.remove('hidden');
    let prodSelect = document.getElementById('purchase-product-select'); prodSelect.innerHTML = '<option value="">-- প্রোডাক্ট সিলেক্ট করুন --</option>';
    let sortedProducts = [...productsDB].sort((a, b) => a.name.localeCompare(b.name));
    sortedProducts.filter(p => !p.isCombo).forEach(p => { prodSelect.innerHTML += `<option value="${p.name}">${p.name} (স্টক: ${p.stock}, কেনা: ৳${p.buy})</option>`; });
    renderPurchaseCart(); renderSupplierTable();
}

function setPurchasePrice(pName) { let p = productsDB.find(x => x.name === pName); if(p) document.getElementById('purchase-price').value = p.buy; }

function addPurchaseItem() {
    let pName = document.getElementById('purchase-product-select').value; let qty = parseFloat(document.getElementById('purchase-qty').value); let price = parseFloat(document.getElementById('purchase-price').value);
    if(!pName || !qty || qty <= 0 || isNaN(price)) return alert("সঠিক পরিমাণ এবং দাম দিন!");
    let existing = purchaseCart.find(i => i.name === pName);
    if(existing) { existing.qty += qty; existing.price = price; } else purchaseCart.push({ name: pName, qty, price });
    document.getElementById('purchase-qty').value = ''; renderPurchaseCart();
}

function removePurchaseItem(index) { purchaseCart.splice(index, 1); renderPurchaseCart(); }

function renderPurchaseCart() {
    let tbody = document.getElementById('purchase-cart-body'); tbody.innerHTML = ''; let total = 0;
    purchaseCart.forEach((item, i) => { let rowTotal = item.qty * item.price; total += rowTotal; tbody.innerHTML += `<tr style="border-bottom:1px solid #ccc; color:#000;"><td style="font-weight:bold;">${item.name}</td><td style="font-weight:bold;">${item.qty}</td><td style="font-weight:bold;">৳${item.price}</td><td style="color:#059669; font-weight:bold;">৳${rowTotal.toFixed(2)}</td><td><button class="btn btn-danger btn-small" onclick="removePurchaseItem(${i})">X</button></td></tr>`; });
    document.getElementById('purchase-total').innerText = `মোট বিল: ৳ ${total.toFixed(2)}`; calculatePurchaseDue(total);
}

function calculatePurchaseDue(cartTotalParam) {
    let total = cartTotalParam !== undefined ? cartTotalParam : purchaseCart.reduce((sum, item) => sum + (item.qty * item.price), 0);
    let paid = parseFloat(document.getElementById('purchase-paid').value) || 0;
    let due = Math.max(0, total - paid);
    document.getElementById('purchase-due').innerText = `নতুন বকেয়া: ৳ ${due.toFixed(2)}`;
}

function finalizePurchase() {
    if(purchaseCart.length === 0) return alert("কার্টে কোনো প্রোডাক্ট নেই!");
    let supplierName = document.getElementById('purchase-supplier').value;
    if(!supplierName) return alert("দয়া করে ডিলার বা কোম্পানির নাম সিলেক্ট করুন!");
    
    let total = purchaseCart.reduce((sum, item) => sum + (item.qty * item.price), 0);
    let paid = parseFloat(document.getElementById('purchase-paid').value) || 0; let due = Math.max(0, total - paid);
    
    let supplier = suppliersDB.find(s => s.name === supplierName); if(supplier) supplier.due += due;
    
    purchaseCart.forEach(item => {
        let p = productsDB.find(prod => prod.name === item.name);
        if(p) {
            p.stock += item.qty; p.buy = item.price;       
            if (item.price > p.buy) { p.priceTrend = 'up'; p.trendDiff = item.price - p.buy; } 
            else if (item.price < p.buy) { p.priceTrend = 'down'; p.trendDiff = p.buy - item.price; }
        }
    });
    
    if(paid > 0) expensesDB.unshift({ id: Date.now(), type: 'daily', cat: 'Purchase Payment: ' + supplierName, amount: paid, date: new Date().toLocaleString('en-US'), rawDate: new Date().getTime() });
    
    purchaseHistoryDB.push({ supplier: supplierName, total: total, paid: paid, due: due, items: purchaseCart, date: new Date().toLocaleString('en-US'), timestamp: Date.now() });
    
    saveData(); 
    alert("✅ মাল ক্রয় সম্পন্ন হয়েছে!");
    document.getElementById('purchaseModal').classList.add('hidden');
    renderAllTables(); renderSupplierTable(); updateCostUI(); switchDashboardView('daily');
}

// ============================================================================
// 11. VOICE COMMAND & SEARCH LOGIC
// ============================================================================
function startVoiceSearch() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return alert("আপনার ব্রাউজার ভয়েস সার্চ সাপোর্ট করে না। Google Chrome ব্যবহার করুন।");
    
    const recognition = new SpeechRecognition();
    recognition.lang = 'bn-BD'; 
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    
    const btn = document.getElementById('btn-voice-search');
    const searchBox = document.getElementById('billing-product-search');
    const originalPlaceholder = searchBox.placeholder;
    
    recognition.onstart = function() {
        btn.classList.add('mic-active');
        searchBox.placeholder = "🎙️ শুনছি... পণ্যের নাম বলুন...";
        searchBox.value = "";
    };
    
    recognition.onresult = function(event) {
        const transcript = event.results[0][0].transcript;
        searchBox.value = transcript;
        filterDropdown('billing-product-search', 'prod-dropdown-list');
        
        let searchVal = transcript.toLowerCase().trim();
        let product = productsDB.find(p => (p.barcode && p.barcode.toLowerCase() === searchVal) || p.name.toLowerCase().includes(searchVal) || (p.shortKey && p.shortKey.toLowerCase() === searchVal)); 
        
        if (product) {
            selectProduct(product.name, product.sell, product.buy);
            searchBox.value = '';
            document.getElementById('prod-dropdown-list').classList.add('hidden');
        } else {
            document.getElementById('prod-dropdown-list').classList.remove('hidden');
        }
    };
    
    recognition.onerror = function(event) { if(event.error === 'not-allowed') alert("মাইক্রোফোনের পারমিশন Allow করুন।"); };
    recognition.onend = function() { btn.classList.remove('mic-active'); searchBox.placeholder = originalPlaceholder; };
    recognition.start();
}

// ============================================================================
// 12. BILLING, CART & RECYCLE BIN
// ============================================================================
function handleBarcodeScan(event) { 
    filterDropdown('billing-product-search', 'prod-dropdown-list'); 
    let searchBox = document.getElementById('billing-product-search'); 
    let searchVal = searchBox.value.toLowerCase().trim(); 
    if (searchVal.length > 3) {
        let product = productsDB.find(p => (p.barcode && p.barcode.toLowerCase() === searchVal) || (p.shortKey && p.shortKey.toLowerCase() === searchVal));
        if (product) { selectProduct(product.name, product.sell, product.buy); searchBox.value = ''; document.getElementById('prod-dropdown-list').classList.add('hidden'); searchBox.focus(); return; }
    }
    if (event.key === 'Enter') { 
        let product = productsDB.find(p => (p.barcode && p.barcode.toLowerCase() === searchVal) || p.name.toLowerCase() === searchVal || (p.shortKey && p.shortKey.toLowerCase() === searchVal)); 
        if (product) { selectProduct(product.name, product.sell, product.buy); searchBox.value = ''; document.getElementById('prod-dropdown-list').classList.add('hidden'); searchBox.focus(); } else { alert("❌ প্রোডাক্ট পাওয়া যায়নি!"); searchBox.value = ''; searchBox.focus(); } 
    } 
}

function selectCustomer(name, dueAmt) { document.getElementById('cus-search-billing').value = name; document.getElementById('cus-dropdown-list').classList.add('hidden'); currentCustomerDue = dueAmt || 0; document.getElementById('bill-prev-due').innerText = `৳ ${currentCustomerDue.toFixed(2)}`; calculateCartTotal(); }
function walkIn() { document.getElementById('cus-search-billing').value = ""; document.getElementById('cus-dropdown-list').classList.add('hidden'); currentCustomerDue = 0; document.getElementById('bill-prev-due').innerText = `৳ 0`; calculateCartTotal(); }
function selectProduct(name, price, buyPrice) { document.getElementById('billing-product-search').value = ""; document.getElementById('prod-dropdown-list').classList.add('hidden'); addToCart(name, 1, price, buyPrice); }

function addToCart(name, qty, price, buyPrice) { 
    let existing = cartItems.find(i => i.name === name); 
    if (existing) { existing.qty += parseFloat(qty); } 
    else { 
        if (buyPrice === undefined) { let p = productsDB.find(prod => prod.name === name); buyPrice = p ? p.buy : 0; } 
        cartItems.push({ name, qty: parseFloat(qty), price, buyPrice }); 
    } 
    renderCart(); 
}

function renderCart() { 
    const body = document.getElementById('cart-items'); if (!body) return; 
    body.innerHTML = ''; let subtotal = 0; 
    if (cartItems.length === 0) { 
        body.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#000; font-weight:bold; padding:20px;">কোনো প্রোডাক্ট যোগ করা হয়নি</td></tr>`; 
    } else { 
        cartItems.forEach((item, i) => { 
            let total = item.qty * item.price; subtotal += total; 
            body.innerHTML += `<tr style="border-bottom:1px solid #cbd5e1;"><td style="font-weight:bold; color:#000000; font-size:15px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:150px;" title="${item.name}">${item.name}</td><td><input type="number" step="any" value="${item.qty}" style="width:100px; height: 38px; font-size: 16px; text-align:center; padding:6px; margin:0; font-weight:bold; border:2px solid #000; border-radius:6px; background: #fff; color: #000;" onchange="updateQty(${i}, this.value)"></td><td><input type="number" step="any" value="${item.price}" style="width:80px; height: 38px; padding:6px; margin:0; border:2px solid #000; border-radius:6px; color:#000; font-weight:bold;" onchange="updateCartPrice(${i}, this.value)"></td><td><input type="number" step="any" value="${total.toFixed(2)}" style="width:95px; height: 38px; font-size: 16px; padding:6px; margin:0; border:2px solid #10b981; border-radius:6px; color:#10b981; font-weight:bold; background: #ecfdf5;" onchange="updateCartTotalDirectly(${i}, this.value)" title="মোট টাকা এখানে বসান"></td><td><button class="btn btn-danger btn-small" onclick="removeFromCart(${i})">X</button></td></tr>`; 
        }); 
    } 
    cartTotal = subtotal; calculateCartTotal(); 
}

function updateQty(i, val) { let qty = parseFloat(val); if (qty <= 0 || isNaN(qty)) qty = 1; cartItems[i].qty = qty; renderCart(); }
function updateCartPrice(i, val) { let p = parseFloat(val); if (p < 0 || isNaN(p)) p = 0; cartItems[i].price = p; renderCart(); }
function updateCartTotalDirectly(i, val) { 
    let newTotal = parseFloat(val); if (newTotal < 0 || isNaN(newTotal)) newTotal = 0; 
    let currentPrice = cartItems[i].price; 
    if (currentPrice > 0) cartItems[i].qty = parseFloat((newTotal / currentPrice).toFixed(3)); 
    else { cartItems[i].price = newTotal; cartItems[i].qty = 1; } 
    renderCart(); 
}
function removeFromCart(i) { cartItems.splice(i, 1); renderCart(); }

function calculateCartTotal() { 
    document.getElementById('bill-subtotal').innerText = `৳ ${cartTotal.toFixed(2)}`; 
    let chk = document.getElementById('chk-prev-due'); let prevDueToAdd = (chk && chk.checked) ? currentCustomerDue : 0; 
    let discInput = document.getElementById('bill-discount'); let discount = parseFloat(discInput ? discInput.value : 0) || 0; 
    let grandTotal = Math.max(0, (cartTotal + prevDueToAdd) - discount); 
    document.getElementById('bill-grand-total').innerText = `Total: ৳ ${grandTotal.toFixed(2)}`; 
    let paidInput = document.getElementById('bill-paid'); if (paidInput) paidInput.value = grandTotal > 0 ? grandTotal.toFixed(2) : ''; 
    updateDueCalculation(grandTotal); 
}

function updateDueCalculation(gTotal) { 
    let grandTotal = gTotal !== undefined ? gTotal : parseFloat(document.getElementById('bill-grand-total').innerText.replace('Total: ৳ ', '')) || 0; 
    let paidInputElem = document.getElementById('bill-paid'); const paidAmt = parseFloat(paidInputElem ? paidInputElem.value : 0) || 0; 
    let dueAmt = document.getElementById('bill-due-amount'); if (dueAmt) dueAmt.value = Math.max(0, grandTotal - paidAmt).toFixed(2); 
}
function clearCart() { if (confirm("কার্ট মুছবেন?")) { cartItems = []; renderCart(); walkIn(); } }
function holdInvoice() { if (cartItems.length === 0) return; let cusName = document.getElementById('cus-search-billing').value || ""; holdInvoices.push({ id: Date.now(), customer: cusName, items: [...cartItems] }); cartItems = []; renderCart(); alert("Hold Successful!"); walkIn(); }
function showHoldList() { if (holdInvoices.length === 0) return alert("কোনো বিল নেই!"); let listStr = holdInvoices.map((inv, i) => `${i+1}. ${inv.customer}`).join('\n'); let choice = prompt(`হোল্ড বিল:\n${listStr}\nনম্বর লিখুন:`); if (choice && holdInvoices[choice-1]) { cartItems = holdInvoices[choice-1].items; document.getElementById('cus-search-billing').value = holdInvoices[choice-1].customer; holdInvoices.splice(choice-1, 1); renderCart(); } }
function resetBillingPage() { renderAllTables(); populateDropdowns(); renderSalesHistory(); cartItems = []; renderCart(); walkIn(); let discInput = document.getElementById('bill-discount'); if (discInput) discInput.value = ''; }

// ============================================================================
// 13. FINALIZE SALE & PRINT
// ============================================================================
function finalizeSale(action) {
    if (cartItems.length === 0) return alert("কার্ট খালি! কোনো প্রোডাক্ট সিলেক্ট করুন।");
    if (!checkUsageLimit('bill')) return showSubscriptionPlans();
    
    let grandTotal = parseFloat(document.getElementById('bill-grand-total').innerText.replace('Total: ৳ ', '')) || 0; 
    let paidAmt = parseFloat(document.getElementById('bill-paid').value) || 0; 
    let currentDueInput = parseFloat(document.getElementById('bill-due-amount').value) || 0; 
    
    let cusName = document.getElementById('cus-search-billing').value.trim();
    if (cusName === "") cusName = "Walk-in Customer";
    
    let invoiceNo = Math.floor(Math.random() * 90000 + 10000).toString(); 
    localStorage.setItem('lastSavedInvoice', "INV-" + invoiceNo);
    
    let dateObj = new Date(); let date = dateObj.toLocaleString('en-US'); 
    let chk = document.getElementById('chk-prev-due'); let pDueAddedToBill = (chk && chk.checked) ? currentCustomerDue : 0; 
    let actualPrevDue = currentCustomerDue || 0; 
    let discInput = document.getElementById('bill-discount'); let discount = parseFloat(discInput ? discInput.value : 0) || 0;
    
    let customerObj = customersDB.find(c => c.name.toLowerCase() === cusName.toLowerCase()); 
    if (!customerObj && cusName.toLowerCase() !== "walk-in customer") { 
        customersDB.push({ name: cusName, phone: "N/A", category: "Normal", due: 0, limit: 5000, img: "" }); 
        customerObj = customersDB[customersDB.length - 1]; 
    }

    let todayBill = cartTotal - discount;
    let newCustomerDue = actualPrevDue;
    if (customerObj) {
        newCustomerDue = (customerObj.due - pDueAddedToBill) + currentDueInput;
        if (newCustomerDue < 0) newCustomerDue = 0;
    }

    let totalBuyCost = 0; let savedItems = JSON.parse(JSON.stringify(cartItems)); 
    cartItems.forEach(i => { 
        let p = productsDB.find(prod => prod.name === i.name); 
        if (p) { 
            if (p.isCombo && p.linkedProducts) {
                p.linkedProducts.forEach(lpName => { let linkedP = productsDB.find(prod => prod.name === lpName); if(linkedP) linkedP.stock -= i.qty; });
            } else { p.stock -= i.qty; }
        } 
        totalBuyCost += (i.qty * (i.buyPrice || 0)); 
    }); 
    
    let invoiceProfit = grandTotal - totalBuyCost;
    salesHistoryDB.unshift({ invoice: "INV-"+invoiceNo, date: date, rawDate: dateObj.getTime(), customer: cusName, total: grandTotal, paid: paidAmt, due: currentDueInput, profit: invoiceProfit, items: savedItems, pDue: pDueAddedToBill, discount: discount });
    if (customerObj) customerObj.due = newCustomerDue; 
    saveData(); 
    
    if (action === 'print') { 
        viewInvoice("INV-"+invoiceNo);
        sendAutoSMS(customerObj ? customerObj.phone : "", cusName, grandTotal);
        setTimeout(resetBillingPage, 1000); 
    } else if (action === 'whatsapp') { 
        resendWhatsAppMemo("INV-"+invoiceNo);
        sendAutoSMS(customerObj ? customerObj.phone : "", cusName, grandTotal);
        resetBillingPage();
    } else { 
        sendAutoSMS(customerObj ? customerObj.phone : "", cusName, grandTotal);
        alert(`✅ বিল সেভ হয়েছে!`); resetBillingPage(); 
    }
}

// ============================================================================
// 14. INVOICE EDIT, RETURN, WHATSAPP & TRASH
// ============================================================================
function resendWhatsAppMemo(invNo) {
    let sale = salesHistoryDB.find(s => s.invoice === invNo); if (!sale) return;
    let phone = (sale.customer !== "Walk-in" && sale.customer !== "Walk-in Customer") ? (customersDB.find(c => c.name === sale.customer)?.phone || "") : "";
    if (!phone || phone === "N/A") return alert("এই কাস্টমারের ফোন নম্বর সেভ করা নেই!");
    
    let waItemsText = ''; sale.items.forEach(item => { waItemsText += `▪ ${item.name} (${item.qty} x ${item.price}) = ৳${(item.qty * item.price).toFixed(2)}\n`; });
    let cartSubTotal = sale.items.reduce((sum, i) => sum + (i.qty * i.price), 0); let todayBill = cartSubTotal - (sale.discount || 0);
    
    let waMessage = `*${shopName}*\n📅 ${new Date(sale.rawDate || sale.date).toLocaleDateString()}\n🧾 Inv: ${sale.invoice.replace('INV-', '')}\n👤 Customer: ${sale.customer}\n\n*-- আইটেমসমূহ --*\n${waItemsText}\n*Subtotal:* ৳${cartSubTotal.toFixed(2)}\n`;
    if (sale.discount > 0) waMessage += `*Discount:* -৳${sale.discount.toFixed(2)}\n`;
    waMessage += `-------------------\n*মোট বিল:* ৳${todayBill.toFixed(2)}\n`;
    if (sale.pDue > 0) waMessage += `*আগের বাকি:* ৳${sale.pDue.toFixed(2)}\n*সর্বমোট:* ৳${(todayBill + sale.pDue).toFixed(2)}\n`;
    waMessage += `*জমা:* ৳${(sale.paid || 0).toFixed(2)}\n-------------------\n*বর্তমান বাকি:* ৳${(sale.due || 0).toFixed(2)}\n\nধন্যবাদ! আবার আসবেন।`;
    window.open(`https://wa.me/${phone.startsWith('0') ? '88' + phone : phone}?text=${encodeURIComponent(waMessage)}`, '_blank');
}

function editInvoice(invNo) {
    if (!confirm("আপনি কি এই বিলটি এডিট করতে চান?\nপুরনো বিলটি ট্র্যাশে চলে যাবে এবং আইটেমগুলো বিলিং পেজে চলে আসবে।")) return;
    let sale = salesHistoryDB.find(s => s.invoice === invNo); if (!sale) return;
    let itemsToEdit = JSON.parse(JSON.stringify(sale.items)); let cusName = sale.customer; let discount = sale.discount || 0;
    
    silentDeleteInvoice(invNo); 
    cartItems = itemsToEdit;
    
    if (cusName !== "Walk-in" && cusName !== "Walk-in Customer") {
        let c = customersDB.find(cus => cus.name === cusName);
        if(c) { document.getElementById('cus-search-billing').value = c.name; currentCustomerDue = c.due; document.getElementById('bill-prev-due').innerText = `৳ ${currentCustomerDue.toFixed(2)}`; document.getElementById('chk-prev-due').checked = true; }
    } else walkIn();
    
    let discInput = document.getElementById('bill-discount'); if (discInput) discInput.value = discount > 0 ? discount : '';
    renderCart(); switchPage('sell'); alert("বিলটি এডিট করার জন্য রেডি!");
}

function returnInvoice(invNo) {
    if (!confirm("মাল ফেরত (Return) নিতে চান?\nস্টক এবং বাকি আগের অবস্থায় ফিরে যাবে।")) return;
    silentDeleteInvoice(invNo, true);
    alert("✅ মাল ফেরত নেওয়া হয়েছে এবং স্টক আপডেট হয়েছে!");
}

function silentDeleteInvoice(invNo, isReturn = false) {
    let saleIdx = salesHistoryDB.findIndex(s => s.invoice === invNo); if (saleIdx === -1) return; 
    let sale = salesHistoryDB[saleIdx]; 
    if (db && navigator.onLine && currentShopID && !currentShopID.startsWith("TRIAL-")) { 
        db.collection('audit_logs').add({ shopID: currentShopID, shopName: shopName, action: isReturn?'RETURNED_INVOICE':'DELETED_INVOICE', invoiceNo: invNo, totalAmount: sale.total, deletedAt: Date.now(), items: sale.items || [] }).catch(e => {}); 
    }
    let localTrash = JSON.parse(localStorage.getItem(`pos_${currentShopID}_trash`) || "[]");
    localTrash.unshift({ ...sale, deletedAt: Date.now() }); localStorage.setItem(`pos_${currentShopID}_trash`, JSON.stringify(localTrash));

    if (sale.items) { 
        sale.items.forEach(item => { 
            let p = productsDB.find(prod => prod.name === item.name); 
            if (p) { if (p.isCombo && p.linkedProducts) p.linkedProducts.forEach(lpName => { let linkedP = productsDB.find(prod => prod.name === lpName); if(linkedP) linkedP.stock += item.qty; }); else p.stock += item.qty; }
        }); 
    } 
    if (sale.due > 0 && sale.customer !== "Walk-in" && sale.customer !== "Walk-in Customer") { let c = customersDB.find(cus => cus.name === sale.customer); if (c) { c.due -= sale.due; if (c.due < 0) c.due = 0; } } 
    salesHistoryDB.splice(saleIdx, 1); saveData(); renderAllTables(); renderSalesHistory(); switchDashboardView('daily');
}

function deleteInvoice(invNo) {
    if (!confirm("ইনভয়েসটি রিসাইকেল বিনে পাঠাতে চান?")) return;
    silentDeleteInvoice(invNo);
    alert("✅ ইনভয়েস ট্র্যাশে পাঠানো হয়েছে!");
}

function openRecycleBin() {
    let localTrash = JSON.parse(localStorage.getItem(`pos_${currentShopID}_trash`) || "[]");
    let tbody = document.getElementById('trash-list-body'); tbody.innerHTML = '';
    if (localTrash.length === 0) tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:15px; color:#000;">বিন খালি!</td></tr>';
    else localTrash.forEach((item, i) => { tbody.innerHTML += `<tr style="border-bottom: 1px solid #ccc;"><td><b style="color:#000;">${item.invoice}</b></td><td style="color:#000;">${item.customer}</td><td style="color:#ef4444; font-weight:bold;">৳${item.total.toFixed(2)}</td><td><button class="btn btn-success btn-small" onclick="restoreInvoice(${i})"><i class="fa-solid fa-undo"></i> Restore</button> <button class="btn btn-danger btn-small" onclick="permDeleteInvoice(${i})"><i class="fa-solid fa-times"></i></button></td></tr>`; });
    document.getElementById('recycleBinModal').classList.remove('hidden');
}

function restoreInvoice(index) {
    let localTrash = JSON.parse(localStorage.getItem(`pos_${currentShopID}_trash`) || "[]"); let item = localTrash[index];
    salesHistoryDB.unshift(item); localTrash.splice(index, 1); localStorage.setItem(`pos_${currentShopID}_trash`, JSON.stringify(localTrash)); saveData(); renderSalesHistory(); switchDashboardView('daily'); openRecycleBin(); alert("✅ রিস্টোর হয়েছে!");
}
function permDeleteInvoice(index) {
    if (!confirm("চিরতরে মুছে যাবে। নিশ্চিত?")) return;
    let localTrash = JSON.parse(localStorage.getItem(`pos_${currentShopID}_trash`) || "[]"); localTrash.splice(index, 1); localStorage.setItem(`pos_${currentShopID}_trash`, JSON.stringify(localTrash)); openRecycleBin();
}

function viewInvoice(invNo) { 
    let sale = salesHistoryDB.find(s => s.invoice === invNo); if (!sale) return; 
    let a4ItemsHtml = ''; let thermalItemsHtml = ''; let cartSubTotal = 0; 
    
    if (sale.items && sale.items.length > 0) { 
        sale.items.forEach((item, index) => { 
            let itemTotal = item.qty * item.price; cartSubTotal += itemTotal; 
            a4ItemsHtml += `<tr style="border-bottom: 1px solid #1e3a8a; color: #000;"><td style="border-right: 1px solid #1e3a8a; padding: 6px; text-align: center;">${index + 1}</td><td style="border-right: 1px solid #1e3a8a; padding: 6px; text-align: left;">${item.name}</td><td style="border-right: 1px solid #1e3a8a; padding: 6px; text-align: center;">${item.qty}</td><td style="border-right: 1px solid #1e3a8a; padding: 6px; text-align: center;">${item.price}</td><td style="padding: 6px; text-align: right;">${itemTotal.toFixed(2)}</td></tr>`; 
            thermalItemsHtml += `<tr style="border-bottom: 1px dashed #ccc; color:#000;"><td style="padding: 4px 0; text-align: left;">${item.name}</td><td style="text-align: center;">${item.price}</td><td style="text-align: center;">${item.qty}</td><td style="text-align: right;">${itemTotal.toFixed(2)}</td></tr>`;
        }); 
    } else { cartSubTotal = sale.total; } 
    
    let pDue = sale.pDue || 0; let discount = sale.discount || 0; 
    let todayBill = cartSubTotal - discount; let totalBillWithDue = todayBill + pDue;
    let finalDue = (sale.due !== undefined) ? Number(sale.due).toFixed(2) : (totalBillWithDue - (sale.paid || 0)).toFixed(2);
    let totalInWords = amountInWords(Math.floor(totalBillWithDue)) + " Taka Only";
    
    let settingsObj = JSON.parse(localStorage.getItem(`pos_${currentShopID}_settings`) || "{}");
    let shopAddress = settingsObj.shopAddress || "ঠিকানা সেট করা হয়নি"; let bismillah = settingsObj.invHeader || "বিসমিল্লাহির রাহমানির রাহিম"; let invNote = settingsObj.invNote || "এখানে যাবতীয় সামগ্রী খুচরা ও পাইকারি বিক্রয় করা হয়।"; let footerCondition = settingsObj.invFooter || "বিঃ দ্রঃ বিক্রীত মাল ফেরত নেওয়া হয় না।"; let phone2Display = settingsObj.phone2 ? ', ' + settingsObj.phone2 : ''; let printSize = settingsObj.printSize || "thermal"; let showDueInReceipt = settingsObj.showDue !== false;
    
    let finalInvoiceHTML = "";
    if (printSize === 'a4') {
        finalInvoiceHTML = `
        <div style="font-family: 'Hind Siliguri', sans-serif; color: #1e3a8a; width: 100%; max-width: 800px; margin: 0 auto; padding: 20px; background: #fff;">
            <div style="text-align: center; margin-bottom: 10px;">
                <p style="font-size: 15px; font-weight: bold; margin: 0;">${bismillah}</p><h1 style="font-size: 38px; font-weight: 900; margin: 5px 0; color: #1e3a8a;">${shopName}</h1>
                <p style="font-size: 16px; font-weight: bold; margin: 5px 0; color: #000;">ঠিকানা: ${shopAddress}</p><p style="font-size: 16px; font-weight: bold; margin: 5px 0; color: #000;">মোবাইল: ${waNumber}${phone2Display}</p>
                <p style="font-size: 14px; margin: 8px auto; padding: 5px 15px; border-radius: 20px; background: #1e3a8a; color: #fff; display: inline-block;">${invNote}</p>
            </div>
            <div style="display: flex; justify-content: space-between; font-size: 15px; font-weight: bold; margin-bottom: 5px;"><div>নং- <span style="color: #000;">${sale.invoice.replace('INV-', '')}</span></div><div style="border: 1px solid #1e3a8a; padding: 2px 10px;">তারিখ: <span style="color: #000;">${sale.date.split(',')[0]}</span></div></div>
            <div style="border: 1px solid #1e3a8a; display: flex; font-size: 15px; font-weight: bold; border-bottom: none;"><div style="width: 70px; padding: 4px 10px; border-right: 1px solid #1e3a8a; background: rgba(30,58,138,0.05);">নাম</div><div style="flex: 1; padding: 4px 10px; color: #000;">${sale.customer}</div></div>
            <table style="width: 100%; border-collapse: collapse; border: 1px solid #1e3a8a; font-size: 15px;"><thead><tr style="border-bottom: 1px solid #1e3a8a; background: rgba(30,58,138,0.05);"><th style="border-right: 1px solid #1e3a8a; padding: 8px; width: 5%; text-align: center;">নং</th><th style="border-right: 1px solid #1e3a8a; padding: 8px; width: 45%; text-align: left;">মালের বিবরণ</th><th style="border-right: 1px solid #1e3a8a; padding: 8px; width: 15%; text-align: center;">পরিমাণ</th><th style="border-right: 1px solid #1e3a8a; padding: 8px; width: 15%; text-align: center;">দর</th><th style="padding: 8px; width: 20%; text-align: right;">টাকা</th></tr></thead><tbody>${a4ItemsHtml}</tbody></table>
            <div style="display: flex; border: 1px solid #1e3a8a; border-top: none;"><div style="flex: 65%; padding: 10px; border-right: 1px solid #1e3a8a; display: flex; flex-direction: column; justify-content: space-between;"><div style="font-weight: bold; font-size: 15px; color: #1e3a8a;">মোট টাকা (কথায়) : <span style="color: #000; text-transform: capitalize; border-bottom: 1px dotted #000;">${totalInWords}</span></div><div style="font-size: 13px; font-weight: bold; margin-top: 20px; color: #1e3a8a;">${footerCondition}</div></div><div style="flex: 35%; font-weight: bold; font-size: 15px; color: #1e3a8a;"><div style="display: flex; border-bottom: 1px solid #1e3a8a;"><div style="width: 50%; padding: 6px 10px; border-right: 1px solid #1e3a8a; text-align: right;">আজকের বিল -</div><div style="width: 50%; padding: 6px 10px; text-align: right; color: #000;">${todayBill.toFixed(2)}</div></div>${showDueInReceipt && pDue > 0 ? `<div style="display: flex; border-bottom: 1px solid #1e3a8a;"><div style="width: 50%; padding: 6px 10px; border-right: 1px solid #1e3a8a; text-align: right;">আগের বাকী -</div><div style="width: 50%; padding: 6px 10px; text-align: right; color: #000;">${pDue.toFixed(2)}</div></div><div style="display: flex; border-bottom: 1px solid #1e3a8a; background: rgba(30,58,138,0.05);"><div style="width: 50%; padding: 6px 10px; border-right: 1px solid #1e3a8a; text-align: right;">সর্বমোট -</div><div style="width: 50%; padding: 6px 10px; text-align: right; color: #000;">${totalBillWithDue.toFixed(2)}</div></div>` : ''}<div style="display: flex; border-bottom: 1px solid #1e3a8a;"><div style="width: 50%; padding: 6px 10px; border-right: 1px solid #1e3a8a; text-align: right;">জমা -</div><div style="width: 50%; padding: 6px 10px; text-align: right; color: #000;">${(sale.paid || 0).toFixed(2)}</div></div><div style="display: flex;"><div style="width: 50%; padding: 6px 10px; border-right: 1px solid #1e3a8a; text-align: right;">বর্তমান বাকী -</div><div style="width: 50%; padding: 6px 10px; text-align: right; color: #dc2626;">${finalDue}</div></div></div></div>
            <div style="display: flex; justify-content: space-between; margin-top: 60px; padding: 0 10px; font-weight: bold; font-size: 15px;"><div style="border-top: 1px dashed #1e3a8a; padding-top: 5px; width: 150px; text-align: center;">ক্রেতার স্বাক্ষর</div><div style="border-top: 1px dashed #1e3a8a; padding-top: 5px; width: 150px; text-align: center;">বিক্রেতার স্বাক্ষর</div></div>
        </div>`;
    } else {
        finalInvoiceHTML = `
        <div style="font-family: 'Hind Siliguri', Arial, sans-serif; color: #000; width: 300px; margin: 0 auto; padding: 10px;">
            <div style="text-align:center; border-bottom: 1px dashed #000; padding-bottom: 10px; margin-bottom: 10px;"><p style="font-size: 12px; margin: 0;">${bismillah}</p><h2 style="font-size: 24px; font-weight: 800; margin: 5px 0;">${shopName}</h2><p style="font-size: 12px; margin: 2px 0;">${shopAddress}</p><p style="font-size: 12px; margin: 2px 0;">Mob: ${waNumber}${phone2Display}</p><p style="font-size: 11px; margin: 3px 0; background:#000; color:#fff; display:inline-block; padding: 2px 5px; border-radius:4px;">${invNote}</p></div>
            <div style="font-size:12px; margin-bottom: 10px; border-bottom: 1px dashed #000; padding-bottom: 5px;"><b>Inv:</b> ${sale.invoice.replace('INV-', '')}<br><b>Date:</b> ${sale.date.split(',')[0]}<br><b>Name:</b> ${sale.customer}</div>
            <table style="width:100%; border-collapse: collapse; font-size: 12px; margin-bottom: 10px;"><tr style="border-bottom: 1px dashed #000;"><th style="text-align:left; padding: 4px 0;">Item</th><th style="text-align:center; padding: 4px 0;">Rate</th><th style="text-align:center; padding: 4px 0;">Qty</th><th style="text-align:right; padding: 4px 0;">Total</th></tr>${thermalItemsHtml}</table>
            <div style="text-align:right; font-size:13px; margin-top: 10px; border-top: 1px dashed #000; padding-top: 5px;"><p style="margin:2px 0;">মোট বিল (Subtotal): ৳${cartSubTotal.toFixed(2)}</p>${discount > 0 ? `<p style="margin:2px 0;">ডিসকাউন্ট: -৳${discount.toFixed(2)}</p>` : ''}${showDueInReceipt && pDue > 0 ? `<p style="margin:2px 0;">আগের বাকী: +৳${pDue.toFixed(2)}</p><h3 style="font-size: 15px; margin: 5px 0;">সর্বমোট বিল: ৳${totalBillWithDue.toFixed(2)}</h3>` : `<h3 style="font-size: 15px; margin: 5px 0;">মোট বিল: ৳${todayBill.toFixed(2)}</h3>`}<p style="margin:2px 0;">জমা (Paid): ৳${(sale.paid || 0).toFixed(2)}</p><h3 style="font-size: 14px; margin: 5px 0; color:#dc2626;">বর্তমান বাকী (Due): ৳${finalDue}</h3></div>
            <div style="text-align:center; margin-top:15px; font-size:11px;">${footerCondition}</div>
        </div>`;
    }
    document.getElementById('reprint-invoice-area').innerHTML = finalInvoiceHTML;
    document.getElementById('invoiceModal').classList.remove('hidden'); 
}

// ============================================================================
// 15. CUSTOMER LEDGER & DUE MANAGEMENT
// ============================================================================
function renderDueTable() { 
    const tbody = document.getElementById('due-list-body'); if (!tbody) return; 
    let searchInput = document.getElementById('due-search'); let searchKeyword = searchInput ? searchInput.value.toLowerCase() : ""; 
    let sortSelect = document.getElementById('due-sort'); let sortType = sortSelect ? sortSelect.value : "high"; 
    
    let debtors = [...customersDB].filter(c => c.name.toLowerCase().includes(searchKeyword) || c.phone.includes(searchKeyword)); 
    if (sortType === 'high' || sortType === 'old') debtors.sort((a, b) => b.due - a.due); 
    else if (sortType === 'name') debtors.sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true})); 
    
    tbody.innerHTML = ''; let totalDue = 0; let actualDebtorsCount = 0; 
    debtors.forEach(c => { 
        totalDue += c.due; if (c.due > 0) actualDebtorsCount++; 
        let dueColor = c.due > 0 ? '#dc2626' : '#059669'; 
        tbody.innerHTML += `<tr><td onclick="viewCustomerLedger('${c.name}')" style="cursor:pointer; color:#000;"><b>${c.name}</b><br><small style="color:#000; font-weight:bold;">${c.phone}</small></td><td style="color:#000; font-weight:bold; font-size: 13px;">View Ledger</td><td style="color:${dueColor}; font-weight:bold; font-size:16px;">৳ ${c.due.toFixed(2)}</td><td class="no-print" style="text-align: center;"><button class="btn btn-warning btn-small" onclick="viewCustomerLedger('${c.name}')">History</button></td></tr>`; 
    }); 
    
    let tmd = document.getElementById('total-market-due-display'); if (tmd) tmd.innerText = `৳ ${totalDue.toFixed(2)}`; 
    let tdd = document.getElementById('total-debtors-display'); if (tdd) tdd.innerText = `${actualDebtorsCount} জন`; 
}

function viewCustomerLedger(name) { 
    activeLedgerCus = name; let c = customersDB.find(cus => cus.name === name); if (!c) return; 
    document.getElementById('history-cus-name').innerText = c.name; 
    document.getElementById('ledger-tot-due').innerText = `৳ ${c.due.toFixed(2)}`; 
    
    let tbody = document.getElementById('history-list-body'); tbody.innerHTML = ''; 
    let totalBuy = 0; let combinedHistory = []; 
    
    salesHistoryDB.forEach(s => { 
        if (s.customer === name) { totalBuy += s.total; combinedHistory.push({ type: 'sale', time: s.rawDate || new Date(s.date).getTime(), dateStr: s.date.split(',')[0], invoice: s.invoice, totalBill: s.total, dueAdded: s.due }); } 
    }); 
    dueCollectionHistoryDB.forEach(col => { 
        if (col.customer === name) combinedHistory.push({ type: 'payment', time: col.rawDate || new Date(col.date).getTime(), dateStr: col.date.split(',')[0] || col.date, amount: col.amount }); 
    }); 
    
    combinedHistory.sort((a, b) => b.time - a.time); 
    if (combinedHistory.length === 0) tbody.innerHTML = '<tr><td colspan="3" style="text-align:center; padding:15px; color:#000;">কোনো লেনদেনের হিস্ট্রি নেই!</td></tr>'; 
    else { 
        combinedHistory.forEach(item => { 
            if (item.type === 'sale') { 
                let dueText = item.dueAdded > 0 ? `<br><small style="color:#ef4444;">বাকি যোগ: ৳${item.dueAdded.toFixed(2)}</small>` : `<br><small style="color:#059669;">Full Paid</small>`; 
                tbody.innerHTML += `<tr style="border-bottom: 1px solid #cbd5e1;"><td>${item.dateStr}</td><td style="color:#000; font-weight:bold;">Bill (${item.invoice})${dueText}</td><td style="color:#ef4444; font-weight:bold;">- ৳${item.totalBill.toFixed(2)}</td></tr>`; 
            } else { 
                tbody.innerHTML += `<tr style="border-bottom: 1px solid #cbd5e1; background: #ecfdf5;"><td>${item.dateStr}</td><td style="color:#059669; font-weight:bold;"><i class="fa-solid fa-hand-holding-dollar"></i> পেমেন্ট রিসিভ</td><td style="color:#059669; font-weight:bold;">+ ৳${item.amount.toFixed(2)}</td></tr>`; 
            } 
        }); 
    } 
    document.getElementById('ledger-tot-buy').innerText = `৳ ${totalBuy.toFixed(2)}`; document.getElementById('historyModal').classList.remove('hidden'); 
}

function receiveDuePrompt() { 
    let amt = parseFloat(prompt(`কত টাকা রিসিভ করছেন?`)); 
    if (amt > 0) { 
        let c = customersDB.find(cus => cus.name === activeLedgerCus); c.due = Math.max(0, c.due - amt); 
        dueCollectionHistoryDB.unshift({ date: new Date().toLocaleString(), rawDate: new Date().getTime(), customer: activeLedgerCus, amount: amt }); 
        saveData(); alert("Payment Received!"); viewCustomerLedger(activeLedgerCus); renderAllTables(); switchDashboardView('daily'); 
    } 
}

// ============================================================================
// 16. COST / EXPENSES TRACKING
// ============================================================================
function switchCostTab(type) { 
    currentCostTab = type; 
    let bD = document.getElementById('btn-daily-cost'); if (bD) bD.classList.replace(type === 'daily' ? 'btn-outline' : 'btn-primary', type === 'daily' ? 'btn-primary' : 'btn-outline'); 
    let bM = document.getElementById('btn-monthly-cost'); if (bM) bM.classList.replace(type === 'monthly' ? 'btn-outline' : 'btn-primary', type === 'monthly' ? 'btn-primary' : 'btn-outline'); 
    let eD = document.getElementById('exp-cat-daily'); if (eD) eD.classList.toggle('hidden', type !== 'daily'); 
    let eM = document.getElementById('exp-cat-monthly'); if (eM) eM.classList.toggle('hidden', type !== 'monthly'); 
    updateCostUI(); 
}

function saveCategory() { 
    let catName = document.getElementById('newCatName').value; if (!catName) return; 
    let t = currentCostTab === 'daily' ? document.getElementById('exp-cat-daily') : document.getElementById('exp-cat-monthly'); 
    let opt = document.createElement('option'); opt.text = catName; t.add(opt); t.value = catName; document.getElementById('addCatModal').classList.add('hidden'); 
}

function addExpense() { 
    let dCat = document.getElementById('exp-cat-daily'); let mCat = document.getElementById('exp-cat-monthly'); 
    const cat = currentCostTab === 'daily' ? (dCat ? dCat.value : 'Other') : (mCat ? mCat.value : 'Other'); 
    const amount = parseFloat(document.getElementById('exp-amount').value) || 0; 
    if (amount === 0) return alert("টাকা দিন!"); 
    expensesDB.unshift({ id: Date.now(), type: currentCostTab, cat: cat, amount: amount, date: new Date().toLocaleString('en-US'), rawDate: new Date().getTime() }); 
    saveData(); updateCostUI(); switchDashboardView('daily'); document.getElementById('exp-amount').value = ''; document.getElementById('exp-note').value = ''; 
}

function deleteExpense(id) { expensesDB = expensesDB.filter(e => e.id !== id); saveData(); updateCostUI(); switchDashboardView('daily'); }

function updateCostUI() { 
    const costList = document.getElementById('exp-list-body'); if (!costList) return; costList.innerHTML = ''; let total = 0; 
    let now = new Date(); let todayStr = now.toDateString(); let currentMonth = now.getMonth(); let currentYear = now.getFullYear();

    expensesDB.forEach(e => { 
        if (e.type === currentCostTab) {
            let eDate = e.rawDate ? new Date(e.rawDate) : new Date(e.date); let isShow = false;
            if (currentCostTab === 'daily' && eDate.toDateString() === todayStr) isShow = true;
            else if (currentCostTab === 'monthly' && eDate.getMonth() === currentMonth && eDate.getFullYear() === currentYear) isShow = true;

            if (isShow) {
                total += e.amount; let displayDate = e.date.split(',')[0];
                costList.innerHTML += `<tr><td style="color:#000; font-weight:bold;">${e.cat} <small>(${displayDate})</small></td><td style="color:#dc2626; font-weight:bold;">৳ ${e.amount.toFixed(2)}</td><td><button class="btn btn-danger btn-small" onclick="deleteExpense(${e.id})">X</button></td></tr>`; 
            }
        }
    }); 
    let ted = document.getElementById('total-exp-display'); if (ted) ted.innerText = `৳ ${total.toFixed(2)}`; 
}

// ============================================================================
// 17. AUTO EOD REPORT (END OF DAY EMAIL)
// ============================================================================
setTimeout(checkAndSendMissedEOD, 5000); 
setInterval(checkAndSendMissedEOD, 60000);

function checkAndSendMissedEOD() {
    if (!currentShopID) return;
    let now = new Date(); let currentHour = now.getHours(); 
    let today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    let todayStr = today.toLocaleDateString('en-US'); let yesterdayStr = yesterday.toLocaleDateString('en-US');
    let lastSentDate = localStorage.getItem(`pos_${currentShopID}_last_auto_eod`);

    if (currentHour >= 23 && lastSentDate !== todayStr) {
        console.log("রাত ১১টা পার হয়েছে। আজকের ইমেইল পাঠানো হচ্ছে..."); processAndSendAutoEmailForDate(today, todayStr);
    } else if (currentHour < 23 && lastSentDate !== todayStr && lastSentDate !== yesterdayStr) {
        console.log("গতকাল সফটওয়্যার বন্ধ ছিল। গতকালের ইমেইল পাঠানো হচ্ছে..."); processAndSendAutoEmailForDate(yesterday, yesterdayStr);
    }
}

function processAndSendAutoEmailForDate(targetDateObj, dateStringToSave) {
    let startOfDay = targetDateObj.getTime(); let endOfDay = startOfDay + (24 * 60 * 60 * 1000) - 1;
    let tSell = 0, tPaid = 0, tDueCol = 0, tCost = 0, tSupplier = 0;

    salesHistoryDB.forEach(s => {
        let sTime = s.rawDate || new Date(s.date).getTime();
        if (sTime >= startOfDay && sTime <= endOfDay) {
            let actualSell = s.total - (s.pDue || 0); if (actualSell < 0) actualSell = 0;
            tSell += actualSell; tPaid += (s.paid || 0);
        }
    });
    dueCollectionHistoryDB.forEach(c => { let cTime = c.rawDate || new Date(c.date).getTime(); if (cTime >= startOfDay && cTime <= endOfDay) tDueCol += (c.amount || 0); });
    expensesDB.forEach(e => {
        let eTime = e.rawDate || new Date(e.date).getTime();
        if (eTime >= startOfDay && eTime <= endOfDay) {
            if (e.cat && (e.cat.startsWith("Supplier Pay:") || e.cat.startsWith("Purchase Payment:"))) tSupplier += e.amount;
            else tCost += e.amount;
        }
    });

    let totalCashIn = tPaid + tDueCol; let totalCashOut = tCost + tSupplier; let netCashInHand = totalCashIn - totalCashOut;
    let reportDateLabel = targetDateObj.toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });

    let emailBody = `Day Closing Report (EOD)\nShop Name: ${shopName}\nDate: ${reportDateLabel}\n\n----- CASH IN (আয়) -----\nTotal Sell: ৳${tSell.toFixed(2)}\nCash Sales: ৳${tPaid.toFixed(2)}\nDue Collection: ৳${tDueCol.toFixed(2)}\n* Total Cash In: ৳${totalCashIn.toFixed(2)}\n\n----- CASH OUT (ব্যয়) -----\nDaily Cost: ৳${tCost.toFixed(2)}\nSupplier Pay: ৳${tSupplier.toFixed(2)}\n* Total Cash Out: ৳${totalCashOut.toFixed(2)}\n\n----- NET CASH IN DRAWER -----\n=> Final Amount: ৳${netCashInHand.toFixed(2)}\n\nGenerated automatically by SmartPOS Pro.`;

    let ownerEmail = localStorage.getItem(`pos_${currentShopID}_user_email`);
    if (!ownerEmail || ownerEmail === "") return;

    if (typeof emailjs !== 'undefined') {
        emailjs.send("YOUR_SERVICE_ID", "YOUR_TEMPLATE_ID", {
            to_email: ownerEmail, shop_name: shopName, report_date: reportDateLabel, message: emailBody
        }).then(function() {
            console.log("✅ EOD Email Sent for " + dateStringToSave);
            localStorage.setItem(`pos_${currentShopID}_last_auto_eod`, dateStringToSave);
        }).catch(function(error) { console.error("❌ EOD Email Failed!", error); });
    }
}

// ============================================================================
// 18. SHARE & UTILITY FUNCTIONS
// ============================================================================
function amountInWords(num) {
    const a = ['','One ','Two ','Three ','Four ', 'Five ','Six ','Seven ','Eight ','Nine ','Ten ','Eleven ','Twelve ','Thirteen ','Fourteen ','Fifteen ','Sixteen ','Seventeen ','Eighteen ','Nineteen '];
    const b = ['', '', 'Twenty','Thirty','Forty','Fifty', 'Sixty','Seventy','Eighty','Ninety'];
    if ((num = num.toString()).length > 9) return 'Overflow';
    let n = ('000000000' + num).substr(-9).match(/^(\d{2})(\d{2})(\d{2})(\d{1})(\d{2})$/);
    if (!n) return; let str = '';
    str += (n[1] != 0) ? (a[Number(n[1])] || b[n[1][0]] + ' ' + a[n[1][1]]) + 'Crore ' : '';
    str += (n[2] != 0) ? (a[Number(n[2])] || b[n[2][0]] + ' ' + a[n[2][1]]) + 'Lakh ' : '';
    str += (n[3] != 0) ? (a[Number(n[3])] || b[n[3][0]] + ' ' + a[n[3][1]]) + 'Thousand ' : '';
    str += (n[4] != 0) ? (a[Number(n[4])] || b[n[4][0]] + ' ' + a[n[4][1]]) + 'Hundred ' : '';
    str += (n[5] != 0) ? ((str != '') ? 'and ' : '') + (a[Number(n[5])] || b[n[5][0]] + ' ' + a[n[5][1]]) : '';
    return str.trim() ? str.trim() : 'Zero';
}

function openShareModal(pName, pPrice) {
    let baseUrl = window.location.origin + "/product-view.html";
    let link = `${baseUrl}?name=${encodeURIComponent(pName)}&price=${pPrice}`;
    document.getElementById('share-link-input').value = link; document.getElementById('qr-code-container').innerHTML = ''; 
    new QRCode(document.getElementById("qr-code-container"), { text: link, width: 180, height: 180, colorDark : "#000000", colorLight : "#ffffff", correctLevel : QRCode.CorrectLevel.H });
    document.getElementById('shareProductModal').classList.remove('hidden');
}
function copyLink() { let linkInput = document.getElementById('share-link-input'); linkInput.select(); document.execCommand("copy"); alert("✅ Link copied to clipboard!"); }
function shareOnWhatsApp() { let link = document.getElementById('share-link-input').value; window.open(`https://wa.me/?text=Check out this product: ${encodeURIComponent(link)}`, '_blank'); }

function printSingleBarcode(name) { let p = productsDB.find(prod => prod.name === name); if (!p) return; let bcode = p.barcode && p.barcode.trim() !== "" ? p.barcode : Math.floor(Math.random() * 89999999 + 10000000).toString(); if (document.getElementById('barcodeModal')) document.getElementById('barcodeModal').classList.remove('hidden'); if (document.getElementById('barcode-shop-name')) document.getElementById('barcode-shop-name').innerText = shopName; if (document.getElementById('barcode-prod-name')) document.getElementById('barcode-prod-name').innerText = p.name; if (document.getElementById('barcode-price')) document.getElementById('barcode-price').innerText = `৳ ${p.sell}`; try { JsBarcode("#barcode-svg", bcode, { format: "CODE128", lineColor: "#000", width: 2, height: 40, displayValue: true, fontSize: 14, margin: 0 }); } catch(e) {} }
function printBarcodeStickers() { let qtyInput = document.getElementById('barcode-qty'); let qty = parseInt(qtyInput ? qtyInput.value : 1) || 1; let stickerHTML = document.getElementById('barcode-print-area').innerHTML; let fullPageHtml = `<div style="display:flex; flex-wrap:wrap; gap:10px; justify-content:center;">`; for (let i = 0; i < qty; i++) { fullPageHtml += `<div style="border:1px solid #ccc; padding:10px; border-radius:5px; margin-bottom:10px;">${stickerHTML}</div>`; } fullPageHtml += `</div>`; printHTML(fullPageHtml); }

function printHTML(htmlContent) { 
    let oldFrame = document.getElementById('print-frame'); if (oldFrame) oldFrame.remove(); 
    let printFrame = document.createElement('iframe'); printFrame.id = 'print-frame'; printFrame.style.position = 'fixed'; printFrame.style.right = '0'; printFrame.style.bottom = '0'; printFrame.style.width = '0'; printFrame.style.height = '0'; printFrame.style.border = '0'; document.body.appendChild(printFrame); 
    let doc = printFrame.contentWindow.document; doc.open(); doc.write(`<!DOCTYPE html><html><head><title>SmartPOS Report</title><style>body { font-family: 'Hind Siliguri', sans-serif, Arial; color: #000; padding: 20px; background: white; } table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 14px; text-align: left; } th, td { border: 1px solid #000; padding: 8px; color:#000; font-weight:bold; } th { background: #f8fafc; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact; } .no-print { display: none !important; } img { max-width: 100%; height: auto; }</style></head><body>${htmlContent}</body></html>`); doc.close(); 
    setTimeout(() => { printFrame.contentWindow.focus(); printFrame.contentWindow.print(); }, 500); 
}

function printReport(areaId) { 
    const sourceArea = document.getElementById(areaId); if (!sourceArea) return alert("প্রিন্ট এরিয়া পাওয়া যাচ্ছে না!"); 
    let htmlContent = ""; 
    if (sourceArea.tagName.toLowerCase() === 'tbody') { 
        let parentTable = sourceArea.closest('table'); 
        if (parentTable) { let cloneTable = parentTable.cloneNode(true); cloneTable.querySelectorAll('.no-print').forEach(el => el.remove()); htmlContent = cloneTable.outerHTML; } 
        else { htmlContent = `<table>${sourceArea.innerHTML}</table>`; } 
    } else { 
        let tempDiv = document.createElement('div'); tempDiv.innerHTML = sourceArea.outerHTML; 
        let originalCanvases = sourceArea.getElementsByTagName('canvas'); let clonedCanvases = tempDiv.getElementsByTagName('canvas'); 
        for (let i = 0; i < originalCanvases.length; i++) { let img = document.createElement('img'); img.src = originalCanvases[i].toDataURL("image/png"); clonedCanvases[i].parentNode.replaceChild(img, clonedCanvases[i]); } 
        tempDiv.querySelectorAll('.no-print').forEach(el => el.remove()); htmlContent = tempDiv.innerHTML; 
    } 
    let invoiceModal = document.getElementById('invoiceModal'); if (invoiceModal) invoiceModal.classList.add('hidden'); 
    printHTML(htmlContent); 
}

function switchPage(pageId) { 
    document.querySelectorAll('.page-section').forEach(p => { p.classList.add('hidden'); p.classList.remove('active'); }); 
    document.querySelectorAll('.nav-menu li').forEach(li => { li.classList.remove('active'); }); 
    const target = document.getElementById(pageId); if (target) { target.classList.remove('hidden'); target.classList.add('active'); } 
    document.querySelectorAll('.nav-menu li').forEach(li => { if (li.getAttribute('onclick') && li.getAttribute('onclick').includes(`'${pageId}'`)) li.classList.add('active'); }); 
    if (pageId === 'dashboard') switchDashboardView('daily'); 
    if (pageId === 'analytics') renderFullAnalytics(); 
    if (pageId === 'due') renderDueTable(); 
    if (pageId === 'profile') loadUserProfileData(); 
}

function updateTime() { const t = document.getElementById('current-time'); if (t) t.innerText = new Date().toLocaleString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }); }

// ======================= END OF OMNI-SYNC SYSTEM =======================
