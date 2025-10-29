// --- CONNECT TO SUPABASE (Using injected environment variables) ---
const SUPABASE_URL = (typeof process !== 'undefined' && process.env.SUPABASE_URL) || 'https://hjqbkhzwhwafpeudcnbt.supabase.co';
const SUPABASE_KEY = (typeof process !== 'undefined' && process.env.SUPABASE_KEY) || 'sb_publishable_3E9gwaK3lTziAkBieu4jiA_EFft9GqO';

// Fallback to the hardcoded key ONLY IF running outside of the Vercel/Node environment.
// NOTE: For true web production security, you must REMOVE the hardcoded key above
// and rely entirely on the injected environment variable.

const { createClient } = supabase;
const supabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY);
// --- END OF SUPABASE CONNECT ---


// === ACCESS CONTROL CONFIGURATION ===
// Pages restricted to 'admin' role
const ADMIN_PAGES = [
    'employees.html',
    'salary.html',
    'departments.html',
    'settings.html',
    'logs.html' // <-- Logs MUST be in the ADMIN_PAGES array to block Managers
];
// Pages accessible to both 'admin' and 'manager'
const MANAGER_PAGES = [
    'dashboard.html',
    'attendance.html',
    'bonuses_deductions.html',
    'transfer.html'
];
const LOGIN_PAGE = 'index.html';
const UNAUTHORIZED_PAGE = 'dashboard.html';

// Global variable to store the logged-in user's role and department
let currentUserRole = null;
let currentUserDepartment = null; 
let roleCheckComplete = false;

async function getCurrentUserRoleAndDepartment() {
    if (roleCheckComplete) {
         return { role: currentUserRole, department: currentUserDepartment };
    }
    
    try {
        const { data: { user } } = await supabaseClient.auth.getUser();
        if (!user) {
            currentUserRole = null;
            currentUserDepartment = null;
            roleCheckComplete = true;
            return { role: null, department: null };
        }
        
        // Fetch user data from our custom 'users' table
        const { data: userData, error } = await supabaseClient
            .from('users')
            .select('role, department_name') 
            .eq('id', user.id)
            .single();

        // Check for error *or* if the user exists but has no role entry yet 
        if (error && error.code !== 'PGRST116') { // PGRST116 is no rows returned
            console.error("Error fetching user role/department:", error.message);
            currentUserRole = 'admin'; // Fallback to admin if DB query fails
        } else {
             // Assign roles, defaulting admin to 'admin' if no role is found 
             currentUserRole = userData && userData.role ? userData.role : 'admin'; 
             currentUserDepartment = userData ? userData.department_name : null;
        }


        roleCheckComplete = true;
        return { role: currentUserRole, department: currentUserDepartment };

    } catch (error) {
        console.error("Authentication check failed:", error.message);
        currentUserRole = null;
        currentUserDepartment = null;
        roleCheckComplete = true;
        return { role: null, department: null }; 
    }
}

async function securityCheck() {
    const currentPage = window.location.pathname.split('/').pop();
    const { role: userRole } = await getCurrentUserRoleAndDepartment();
    
    if (currentPage === LOGIN_PAGE || currentPage === '') {
        if (userRole) {
            window.location.href = 'dashboard.html';
        }
        return;
    }
    
    if (!userRole) {
        alert("Session expirée ou non connecté. Veuillez vous connecter.");
        window.location.href = LOGIN_PAGE;
        return;
    }

    // BLOCK managers if the current page is in the ADMIN_PAGES list
    if (ADMIN_PAGES.includes(currentPage) && userRole !== 'admin') {
        alert("Accès refusé. Vous n'avez pas les permissions d'administrateur.");
        window.location.href = UNAUTHORIZED_PAGE;
        return;
    }
    
    // VISUAL HIDING LOGIC for Managers
    if (userRole === 'manager') {
        const adminLinks = document.querySelectorAll('.admin-only-link');
        adminLinks.forEach(link => {
            link.style.display = 'none';
        });
    }

    // Set welcome text based on role
    const headerTitle = document.querySelector('.main-header h2');
    if (headerTitle) {
        headerTitle.textContent = (userRole === 'admin') ? 'Bienvenue Administrateur' : 'Bienvenue Manager';
    }
}
// === END OF ACCESS CONTROL CONFIGURATION ===


// === LOGGING FUNCTIONS ===

async function createLogEntry(action, details, target_email = null, target_role = null) {
    const { role: userRole } = await getCurrentUserRoleAndDepartment();
    const { data: { user: currentUser } } = await supabaseClient.auth.getUser();
    
    if (!currentUser) return; // Cannot log if user is unknown

    const logEntry = {
        timestamp: new Date().toISOString(),
        user_id: currentUser.id,
        user_email: currentUser.email,
        user_role: userRole,
        action: action,
        details: details,
        target_email: target_email,
        target_role: target_role
    };

    try {
        const { error } = await supabaseClient.from('logs').insert([logEntry]);
        if (error) {
            console.error("Error writing log entry:", error.message);
        }
    } catch (error) {
        console.error("Unexpected error writing log:", error.message);
    }
}

// === LOGGING FUNCTIONS ===
// ... (createLogEntry function is above this)

async function fetchLogs() {
    const logsTableBody = document.getElementById("logsTableBody");
    if (!logsTableBody) return;

    logsTableBody.innerHTML = '<tr><td colspan="4">Chargement...</td></tr>';
    
    try {
        // --- ISOLATED AND SIMPLIFIED QUERY ---
        const { data: logs, error } = await supabaseClient
            .from('logs') // Ensure the table name is 'logs'
            .select('*')
            .order('timestamp', { ascending: false })
            .limit(100); 
        // --- END OF QUERY ---
            
        if (error) {
            console.error("Supabase Log Fetch Error:", error);
            throw new Error(error.message);
        }
        
        logsTableBody.innerHTML = '';
        let logsHtml = ''; // Use a string builder for performance
        
        logs.forEach(log => {
            logsHtml += `
                <tr>
                    <td>${new Date(log.timestamp).toLocaleString('fr-FR')}</td>
                    <td>${log.user_email} (${log.user_role})</td>
                    <td>${log.action}</td>
                    <td>${log.details}</td>
                </tr>
            `;
        });
        logsTableBody.innerHTML = logsHtml; // Single DOM update
        

        if (logs.length === 0) {
            logsTableBody.innerHTML = '<tr><td colspan="4">Aucune activité récente.</td></tr>';
        }

    } catch (error) {
        console.error("Fatal Error fetching logs:", error.message);
        // Display a detailed error message to the user:
        logsTableBody.innerHTML = `<tr><td colspan="4" style="color: red;">Erreur Critique de Chargement: ${error.message}</td></tr>`;
    }
}
// === END OF LOGGING FUNCTIONS ===


// === USER MANAGEMENT FUNCTIONS ===

async function fetchUsers() {
    const tableBody = document.getElementById("usersTableBody");
    if (!tableBody) return;

    tableBody.innerHTML = '<tr><td colspan="3">Chargement...</td></tr>';

    try {
        // 1. Fetch users from our custom 'users' table (which holds the role)
        const { data: usersData, error: usersError } = await supabaseClient
            .from('users')
            .select('id, email, role, department_name') 
            .order('email', { ascending: true });
        
        if (usersError) throw usersError;
        
        // 2. Get current logged-in user to prevent changing their own role/deleting themselves
        const { data: { user: currentUser } } = await supabaseClient.auth.getUser();

        let usersHtml = ''; // Use a string builder
        
        if (usersData.length === 0) {
            usersTableBody.innerHTML = '<tr><td colspan="3">Aucun utilisateur trouvé.</td></tr>';
            return;
        }

        usersData.forEach(user => {
            const isCurrentUser = currentUser && currentUser.id === user.id;
            const disabled = isCurrentUser ? 'disabled' : '';
            const roleClass = (user.role === 'admin') ? 'text-danger' : ''; 
            const roleText = (user.role === 'admin') ? 'Administrateur' : 'Manager';
            const deptDisplay = user.department_name ? `(${user.department_name})` : '';

            usersHtml += `
                <tr data-id="${user.id}" data-email="${user.email}" data-role="${user.role}" data-department="${user.department_name || ''}">
                    <td>${user.email} ${isCurrentUser ? '(Vous)' : ''}</td>
                    <td><span class="${roleClass}">${roleText}</span> ${deptDisplay}</td>
                    <td> 
                        <button class="btn-edit-role btn-edit" data-id="${user.id}" ${disabled}>Modifier Rôle</button> 
                        <button class="btn-delete-user btn-danger" data-id="${user.id}" ${disabled}>Supprimer</button> 
                    </td>
                </tr> 
            `;
        });
        tableBody.innerHTML = usersHtml; // Single DOM update

    } catch (error) {
        console.error("Error fetching users:", error.message);
        tableBody.innerHTML = '<tr><td colspan="3" style="color: red;">Erreur de chargement des utilisateurs.</td></tr>';
    }
}


// === DEPARTMENT FUNCTIONS ===
async function fetchDepartments() {
    const departmentsTableBody = document.querySelector("#departmentsTable tbody");
    if (!departmentsTableBody) return;
    try {
        const { data, error } = await supabaseClient.from('departments').select('*').order('name', { ascending: true });
        if (error) { console.error("Error fetching departments:", error.message); return; }
        
        let departmentsHtml = '';
        
        data.forEach((department, index) => {
            departmentsHtml += `
                <tr data-name="${department.name}">
                    <td>${index + 1}</td> <td>${department.name}</td>
                    <td> <button class="btn-edit" data-id="${department.name}">Modifier</button> <button class="btn-delete btn-danger" data-id="${department.name}">Supprimer</button> </td>
                </tr> `;
        });
        departmentsTableBody.innerHTML = departmentsHtml; // Single DOM update

    } catch (error) { console.error("Unexpected error fetching departments:", error.message); }
}

async function loadDepartmentsDropdown() {
    const addDropdown = document.getElementById("employeeDepartment");
    const editDropdown = document.getElementById("editEmployeeDepartment");
    if (!addDropdown && !editDropdown) return;
    try {
        const { data, error } = await supabaseClient.from('departments').select('name').order('name', { ascending: true });
        if (error) { console.error("Error loading departments:", error.message); if(addDropdown) addDropdown.innerHTML = '<option value="">Erreur</option>'; if(editDropdown) editDropdown.innerHTML = '<option value="">Erreur</option>'; return; }
        let optionsHtml = '<option value="">-- Aucun --</option>';
        data.forEach(department => { optionsHtml += `<option value="${department.name}">${department.name}</option>`; });
        if(addDropdown) addDropdown.innerHTML = optionsHtml;
        if(editDropdown) editDropdown.innerHTML = optionsHtml;
    } catch (error) { console.error("Unexpected error loading departments:", error.message); }
}

async function loadDepartmentsForTransfer() {
    const fromDropdown = document.getElementById("fromShopSelect");
    const toDropdown = document.getElementById("toShopSelect");
    if (!fromDropdown || !toDropdown) return;
    try {
        let query = supabaseClient.from('departments').select('name').order('name', { ascending: true });

        const { data, error } = await query;
        if (error) { console.error("Error loading departments for transfer:", error.message); fromDropdown.innerHTML = '<option value="">Erreur</option>'; toDropdown.innerHTML = '<option value="">Erreur</option>'; return; }
        
        let optionsHtml = '<option value="">-- Sélectionner --</option>';
        data.forEach(department => { optionsHtml += `<option value="${department.name}">${department.name}</option>`; });
        fromDropdown.innerHTML = optionsHtml;
        toDropdown.innerHTML = optionsHtml;
        toDropdown.disabled = true;

        fromDropdown.disabled = false; // Ensure it's never auto-disabled if loaded here

    } catch (error) { console.error("Unexpected error loading departments for transfer:", error.message); }
}

async function loadDepartmentsForAttendanceFilter() {
    const filterDropdown = document.getElementById("attendanceShopFilter");
    if (!filterDropdown) return;
    try {
        let query = supabaseClient.from('departments').select('name').order('name', { ascending: true });

        // Managers only see their own department in the filter
        if (currentUserRole === 'manager' && currentUserDepartment) {
            query = supabaseClient.from('departments').select('name').eq('name', currentUserDepartment);
        }

        const { data, error } = await query;
        if (error) { throw error; }

        filterDropdown.innerHTML = '';
        if (currentUserRole === 'admin') {
             filterDropdown.innerHTML = '<option value="all">-- Tous les Départements --</option>';
        }

        data.forEach(department => {
            const option = `<option value="${department.name}">${department.name}</option>`;
            filterDropdown.innerHTML += option;
        });

        if (currentUserRole === 'manager' && currentUserDepartment) {
            filterDropdown.value = currentUserDepartment;
            filterDropdown.disabled = true;
        }

    } catch (error) {
        console.error("Error loading departments for filter:", error.message);
    }
}
// --- END OF DEPARTMENT FUNCTIONS ---


// === EMPLOYEE FUNCTIONS ===
async function fetchEmployees() {
    const employeesTableBody = document.querySelector("#employeesTable tbody");
    if (!employeesTableBody) return;
    try {
        const { data, error } = await supabaseClient.from('employees').select('*').order('name', { ascending: true });
        if (error) { console.error("Error fetching employees:", error.message); return; }
        
        let employeesHtml = '';
        
        data.forEach(employee => {
            employeesHtml += `
                <tr data-id="${employee.id}" data-name="${employee.name}" data-phone="${employee.phone_number || ''}" data-dob="${employee.dob || ''}" data-rate="${employee.hourly_rate || 0}" data-department="${employee.department_name || ''}">
                    <td>${employee.name}</td> <td>${employee.phone_number || ''}</td> <td>${employee.department_name || ''}</td> <td>${employee.hourly_rate || 0}</td>
                    <td> <button class="btn-edit" data-id="${employee.id}">Modifier</button> <button class="btn-delete btn-danger" data-id="${employee.id}">Supprimer</button> </td>
                </tr> `;
        });
        employeesTableBody.innerHTML = employeesHtml; // Single DOM update

    } catch (error) { console.error("Unexpected error fetching employees:", error.message); }
}

async function loadEmployeesDropdownForSalary() {
    const dropdown = document.getElementById("salaryEmployeeSelect"); if (!dropdown) return;
    try {
        const { data, error } = await supabaseClient.from('employees').select('id, name').order('name', { ascending: true });
        if (error) { throw error; }
        let optionsHtml = '<option value="all">-- Tous les Employés --</option>';
        optionsHtml += '<option value="">-- Choisir un employé spécifique --</option>';
        data.forEach(employee => {
            optionsHtml += `<option value="${employee.id}">${employee.name}</option>`;
        });
        dropdown.innerHTML = optionsHtml;
    } catch (error) {
        console.error("Error loading employees for salary:", error.message);
        dropdown.innerHTML = '<option value="">Erreur</option>';
    }
}

async function getEmployeeHourlyRate(employeeId) {
    const rateDisplaySpan = document.getElementById("selectedEmployeeRate");
    const rateDisplayDiv = document.getElementById("hourlyRateDisplay");
    if (!rateDisplaySpan || !rateDisplayDiv) return;

    if (!employeeId || employeeId === 'all' || employeeId === '') {
        rateDisplaySpan.textContent = '--';
        rateDisplayDiv.style.display = 'none';
        return;
    } else {
         rateDisplayDiv.style.display = 'block';
    }

    try {
        const { data, error } = await supabaseClient.from('employees').select('hourly_rate').eq('id', employeeId).single();
        if (error) { console.error("Error fetching hourly rate:", error.message); rateDisplaySpan.textContent = 'Erreur'; }
        else if (data) { rateDisplaySpan.textContent = data.hourly_rate || 0; }
        else { rateDisplaySpan.textContent = '0';}
    } catch (error) { console.error("Unexpected error fetching rate:", error.message); rateDisplaySpan.textContent = 'Erreur';}
}

async function loadEmployeesDropdownForReport() {
    const dropdown = document.getElementById("reportEmployeeSelect"); if (!dropdown) return;
    try { const { data, error } = await supabaseClient.from('employees').select('id, name').order('name', { ascending: true }); if (error) { console.error("Error loading employees for report:", error.message); dropdown.innerHTML = '<option value="">Erreur</option>'; return; } 
    let optionsHtml = '<option value="all">-- Tous les Employés --</option>';
    data.forEach(employee => { optionsHtml += `<option value="${employee.id}">${employee.name}</option>`; }); 
    dropdown.innerHTML = optionsHtml;
    } catch (error) { console.error("Unexpected error loading employees for report:", error.message); }
}

async function loadEmployeesForTransfer(departmentName) {
    const dropdown = document.getElementById("employeeToTransferSelect"); if (!dropdown) return; 
    dropdown.innerHTML = '<option value="">Chargement...</option>'; dropdown.disabled = true; const toShopSelect = document.getElementById("toShopSelect"); if(toShopSelect) toShopSelect.disabled = true; const confirmBtn = document.getElementById("confirmTransferButton"); if(confirmBtn) confirmBtn.disabled = true; if (!departmentName) { dropdown.innerHTML = '<option value="">-- Sélectionner d\'abord un département --</option>'; return; }
    
    try { 
        const { data, error } = await supabaseClient.from('employees').select('id, name').eq('department_name', departmentName).order('name', { ascending: true }); 
        if (error) { console.error("Error loading employees for transfer:", error.message); dropdown.innerHTML = '<option value="">Erreur</option>'; return; } 
        if (data.length === 0) { dropdown.innerHTML = '<option value="">-- Aucun employé --</option>'; } else { 
            let optionsHtml = '<option value="">-- Sélectionner --</option>';
            data.forEach(employee => { optionsHtml += `<option value="${employee.id}">${employee.name}</option>`; });
            dropdown.innerHTML = optionsHtml;
            dropdown.disabled = false; 
        } 
    } catch (error) { console.error("Unexpected error loading employees for transfer:", error.message); dropdown.innerHTML = '<option value="">Erreur</option>'; }
}

async function loadEmployeesDropdownForBD() {
    const dropdown = document.getElementById("bdEmployeeSelect");
    if (!dropdown) return;
    try {
        let query = supabaseClient.from('employees').select('id, name').order('name', { ascending: true });

        // Managers only see employees in their own department
        if (currentUserRole === 'manager' && currentUserDepartment) {
            query = supabaseClient.from('employees').select('id, name').eq('department_name', currentUserDepartment).order('name', { ascending: true });
        }

        const { data, error } = await query;
        if (error) { throw error; }
        let optionsHtml = '<option value="">-- Choisir un employé --</option>';
        data.forEach(employee => {
            optionsHtml += `<option value="${employee.id}">${employee.name}</option>`;
        });
        dropdown.innerHTML = optionsHtml;
    } catch (error) {
        console.error("Error loading employees for BD:", error.message);
        dropdown.innerHTML = '<option value="">Erreur</option>';
    }
}
// --- END OF EMPLOYEE FUNCTIONS ---


// === UTILITY FUNCTIONS ===
function getTodayDateString() { const today = new Date(); const year = today.getFullYear(); const month = String(today.getMonth() + 1).padStart(2, '0'); const day = String(today.getDate()).padStart(2, '0'); return `${year}-${month}-${day}`; }
function formatTime(date) { if (!date) return '--'; return new Date(date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }
function calculateHoursWorked(startTime, endTime) { if (!startTime || !endTime) { return 0; } const start = new Date(startTime); const end = new Date(endTime); const diffMilliseconds = end - start; if (diffMilliseconds < 0) { return 0; } const diffHours = diffMilliseconds / 1000 / 60 / 60; return parseFloat(diffHours.toFixed(2)); }

function exportTableToCSV(tableId, filename = 'export.csv') {
    const table = document.getElementById(tableId);
    if (!table) { console.error(`Table with ID "${tableId}" not found.`); return; }
    let csvContent = "\uFEFF";
    const headers = [];
    table.querySelectorAll('thead th').forEach(th => {
        headers.push(`"${th.textContent.replace(/"/g, '""')}"`);
    });
    csvContent += headers.join(';') + '\r\n';
    table.querySelectorAll('tbody tr').forEach(tr => {
        if (tr.children.length === 1 && tr.children[0].colSpan > 1) { return; }
        const rowData = [];
        tr.querySelectorAll('td').forEach(td => {
             let cellText = td.innerText || td.textContent;
             cellText = cellText.trim().replace(/"/g, '""');
            rowData.push(`"${cellText}"`);
        });
        csvContent += rowData.join(';') + '\r\n';
    });
    if (tableId === 'reportResultsTable') {
         const totalHoursEl = document.getElementById('reportTotalHours');
         const totalHours = totalHoursEl ? totalHoursEl.textContent : '0.00';
         csvContent += '\r\n';
         csvContent += `"${""}";"${""}";"${"Total Heures (Période):"}";"${totalHours.replace(/"/g, '""')}";"${""}"\r\n`;
    }
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    if (link.download !== undefined) {
        const url = URL.createObjectURL(blob);
        link.setAttribute("href", url);
        link.setAttribute("download", filename);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    } else {
        alert("Export CSV n'est pas supporté sur ce navigateur.");
    }
}

function exportSingleSalaryToCSV(filename = 'export.csv') {
    let csvContent = "\uFEFF";
    const safeGetText = (selector) => {
        const el = document.querySelector(selector);
        return el ? el.textContent.trim().replace(/"/g, '""') : '--';
    };
    const safeGetInfo = (selector) => {
        const el = document.querySelector(selector);
        if (!el) return { label: 'Inconnu', value: '--' };
        const label = el.querySelector("strong")?.textContent || 'Inconnu';
        let value = el.textContent.replace(label, '').replace(':', '').trim();
        if (selector === "#employeeInfoDisplay p:nth-child(2)") {
             value = safeGetText("#selectedEmployeeRate") + " DA/heure";
        }
        return { label: label.replace(':', '').trim(), value: value.replace(/"/g, '""') };
    };
    const empInfo = safeGetInfo("#employeeInfoDisplay p:nth-child(1)");
    const rateInfo = safeGetInfo("#employeeInfoDisplay p:nth-child(2)");
    const totalHours = safeGetText("#totalHoursWorked");
    const salaireBrut = safeGetText("#salaireBrut");
    const retenue = safeGetText("#retenueDisplay");
    const prime = safeGetText("#primeDisplay");
    const netAPayer = safeGetText("#netAPayer");
    csvContent += '"Catégorie";"Valeur"\r\n';
    csvContent += `"${empInfo.label}";"${empInfo.value}"\r\n`;
    csvContent += `"${rateInfo.label}";"${rateInfo.value}"\r\n`;
    csvContent += `"Heures Travaillées";"${totalHours}"\r\n`;
    csvContent += `"Salaire Brut";"${salaireBrut} DA"\r\n`;
    csvContent += `"Total Retenues";"-${retenue} DA"\r\n`;
    csvContent += `"Total Primes";"+${prime} DA"\r\n`;
    csvContent += `"Net à Payer";"${netAPayer} DA"\r\n`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    if (link.download !== undefined) {
        const url = URL.createObjectURL(blob);
        link.setAttribute("href", url);
        link.setAttribute("download", filename);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    } else {
        alert("Export CSV n'est pas supporté sur ce navigateur.");
    }
}
// --- END OF UTILITY FUNCTIONS ---


// === ATTENDANCE FUNCTIONS ===
async function loadClockingSheet(filterShop = 'all') {
    const clockingTableBody = document.getElementById("clockingTableBody");
    const currentDateDisplay = document.getElementById("currentDateDisplay");
    if (!clockingTableBody || !currentDateDisplay) return;

    const today = getTodayDateString();
    currentDateDisplay.textContent = today;
    clockingTableBody.innerHTML = '<tr><td colspan="6">Chargement...</td></tr>';

    try {
        let employeeQuery = supabaseClient.from('employees').select('id, name, department_name').order('name', { ascending: true });
        
        // Manager restriction: only show employees in their department
        let effectiveFilter = filterShop;
        if (currentUserRole === 'manager' && currentUserDepartment) {
            effectiveFilter = currentUserDepartment;
        }

        if (effectiveFilter !== 'all') { employeeQuery = employeeQuery.eq('department_name', effectiveFilter); }
        
        const { data: employees, error: empError } = await employeeQuery;
        if (empError) throw empError;

        const employeeIds = employees.map(emp => emp.id);
        if (employeeIds.length === 0) { clockingTableBody.innerHTML = '<tr><td colspan="6">Aucun employé trouvé pour ce filtre.</td></tr>'; return; }

        const { data: records, error: recError } = await supabaseClient
            .from('attendance_records')
            .select('employee_id, clock_in_time, clock_out_time')
            .eq('date', today)
            .in('employee_id', employeeIds)
            .order('clock_in_time', { ascending: false });
        if (recError) throw recError;

        clockingTableBody.innerHTML = '';
        let clockingHtml = ''; // Use string builder
        
        employees.forEach(employee => {
            const latestRecord = records.find(rec => rec.employee_id === employee.id);
            let statusText = '<span class="status-absent">Absent</span>';
            let isClockedIn = false;
            let clockInTimeFormatted = '--';
            let clockOutTimeFormatted = '--';

            if (latestRecord) {
                const clockInTime = latestRecord.clock_in_time;
                const clockOutTime = latestRecord.clock_out_time;
                if (clockInTime) { clockInTimeFormatted = formatTime(clockInTime); }
                if (clockOutTime) { clockOutTimeFormatted = formatTime(clockOutTime); }
                if (clockInTime && !clockOutTime) {
                    statusText = `<span class="status-present">Présent (depuis ${clockInTimeFormatted})</span>`;
                    isClockedIn = true;
                } else if (clockInTime && clockOutTime) {
                     const openRecord = records.find(rec => rec.employee_id === employee.id && !rec.clock_out_time);
                     if(openRecord){
                         statusText = `<span class="status-present">Présent (depuis ${formatTime(openRecord.clock_in_time)})</span>`; 
                         isClockedIn = true;
                         clockInTimeFormatted = formatTime(openRecord.clock_in_time);
                         clockOutTimeFormatted = '--';
                     } else {
                        statusText = `<span class="status-out">Sorti</span>`;
                        isClockedIn = false;
                     }
                }
            }

            clockingHtml += `
                <tr data-employee-id="${employee.id}" data-department="${employee.department_name || ''}">
                    <td>${employee.name}</td>
                    <td>${employee.department_name || '--'}</td>
                    <td>${statusText}</td>
                    <td>${clockInTimeFormatted}</td>
                    <td>${clockOutTimeFormatted}</td>
                    <td>
                        <button class="btn-primary btn-clock-in" ${isClockedIn ? 'disabled' : ''}>Entrée</button>
                        <button class="btn-danger btn-clock-out" ${!isClockedIn ? 'disabled' : ''}>Sortie</button>
                    </td>
                </tr>
            `;
        });
        clockingTableBody.innerHTML = clockingHtml; // Single DOM update

    } catch (error) {
        console.error("Error loading clocking sheet:", error.message);
        clockingTableBody.innerHTML = '<tr><td colspan="6" style="color: red;">Erreur de chargement</td></tr>';
    }
}
// === END OF ATTENDANCE FUNCTIONS ---


// === BONUS/DEDUCTION FUNCTIONS ===
async function fetchBonusesDeductions(statusFilter = 'all') {
    const tableBody = document.getElementById("bonusesDeductionsTableBody");
    if (!tableBody) return;

    tableBody.innerHTML = '<tr><td colspan="7">Chargement...</td></tr>';

    try {
        let query = supabaseClient
            .from('bonuses_deductions')
            .select(`*, employees ( name, department_name )`)
            .order('date', { ascending: false });
        
        if (statusFilter !== 'all') { query = query.eq('status', statusFilter); }
        const { data, error } = await query;
        if (error) { throw error; }

        tableBody.innerHTML = '';
        let filteredData = data;
        
        // Manager restriction: filter data by department
        if (currentUserRole === 'manager' && currentUserDepartment) {
             filteredData = data.filter(item => item.employees && item.employees.department_name === currentUserDepartment);
        }
        
        if (filteredData.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="7">Aucune ${statusFilter === 'all' ? 'prime ou retenue' : 'entrée'} trouvée ${currentUserRole === 'manager' ? 'pour votre département' : ''}.</td></tr>`;
            return;
        }

        let bdHtml = ''; // Use string builder
        
        filteredData.forEach(item => {
            let statusText = ''; let statusClass = '';
            if (item.type === 'prime') { statusText = (item.status === 'a_payer') ? 'À Payer' : 'Payé'; statusClass = (item.status === 'a_payer') ? 'status-a-payer' : 'status-paye'; }
            else { statusText = (item.status === 'non_rembourse') ? 'Non Remboursé' : 'Remboursé'; statusClass = (item.status === 'non_rembourse') ? 'status-non-rembourse' : 'status-rembourse'; }

            // Action buttons are visible for all authenticated users (RLS handles security)
            let actionButtons = `
                <button class="btn-edit" data-id="${item.id}">Modifier</button>
                <button class="btn-delete btn-danger" data-id="${item.id}">Supprimer</button>
            `;

            bdHtml += `
                <tr data-id="${item.id}" data-type="${item.type}" data-status="${item.status}"
                    data-employee-id="${item.employee_id}" data-employee-name="${item.employees ? item.employees.name : ''}"
                    data-amount="${item.amount}" data-date="${item.date}" data-description="${item.description || ''}">
                    <td>${item.employees ? item.employees.name : 'Employé inconnu'}</td>
                    <td>${item.type === 'prime' ? 'Prime' : 'Retenue'}</td>
                    <td>${item.amount}</td>
                    <td>${item.date}</td>
                    <td>${item.description || '--'}</td>
                    <td class="status-cell ${statusClass}" style="cursor:pointer;" title="Cliquer pour changer le statut">
                        ${statusText} ${item.status_timestamp ? '('+new Date(item.status_timestamp).toLocaleDateString('fr-FR') +')' : ''}
                    </td>
                    <td>
                        ${actionButtons}
                    </td>
                </tr> `;
        });
        tableBody.innerHTML = bdHtml; // Single DOM update

    } catch (error) {
        console.error("Error fetching bonuses/deductions:", error.message);
        tableBody.innerHTML = '<tr><td colspan="7" style="color: red;">Erreur de chargement</td></tr>';
    }
}
// === END OF BONUS/DEDUCTION FUNCTIONS ===


// === DASHBOARD FUNCTIONS ===
async function loadDashboardData() {
    const totalEmployeesSpan = document.getElementById("total-employees");
    const totalDepartmentsSpan = document.getElementById("total-departments");
    const totalPrimesSpan = document.getElementById("total-primes-a-payer");
    const totalAvancesSpan = document.getElementById("total-avances-non-rembourses");
    const overviewContainer = document.getElementById("dashboard-attendance-overview");

    // --- 1. Load Card Data ---
    if (totalEmployeesSpan) { 
        try {
            // Manager restriction: only count employees and departments they manage
            let empQuery = supabaseClient.from('employees').select('*', { count: 'exact', head: true });
            let deptQuery = supabaseClient.from('departments').select('*', { count: 'exact', head: true });
            let bdQuery = supabaseClient.from('bonuses_deductions').select('amount, type, status');

            if (currentUserRole === 'manager' && currentUserDepartment) {
                 empQuery = empQuery.eq('department_name', currentUserDepartment);
                 deptQuery = deptQuery.eq('name', currentUserDepartment); // Should only return 1 or 0
                 bdQuery = supabaseClient.from('bonuses_deductions')
                    .select('amount, type, status, employees(department_name)')
                    .in('status', ['a_payer', 'non_rembourse']);
            }
            
            // Counts
            const { count: employeeCount, error: empError } = await empQuery;
            if (empError) throw empError;
            totalEmployeesSpan.textContent = employeeCount;

            const { count: departmentCount, error: deptError } = await deptQuery;
            if (deptError) throw deptError;
            totalDepartmentsSpan.textContent = departmentCount;
            
            // Financials
            const { data: bdItems, error: bdError } = await bdQuery;
            if (bdError) throw bdError;

            let totalPrimes = 0;
            let totalAvances = 0;
            
            bdItems.forEach(item => {
                 let shouldCount = true;
                 if (currentUserRole === 'manager' && currentUserDepartment) {
                    shouldCount = item.employees && item.employees.department_name === currentUserDepartment;
                 }
                
                if (shouldCount) {
                     if (item.type === 'prime' && item.status === 'a_payer') {
                         totalPrimes += parseFloat(item.amount) || 0;
                     } else if (item.type === 'retenue' && item.status === 'non_rembourse') {
                         totalAvances += parseFloat(item.amount) || 0;
                     }
                }
            });

            if(totalPrimesSpan) totalPrimesSpan.textContent = `${totalPrimes.toFixed(2)} DA`;
            if(totalAvancesSpan) totalAvancesSpan.textContent = `${totalAvances.toFixed(2)} DA`;
            
        } catch (error) {
            console.error("Error loading dashboard card data:", error.message);
            if(totalEmployeesSpan) totalEmployeesSpan.textContent = 'Er';
            if(totalDepartmentsSpan) totalDepartmentsSpan.textContent = 'Er';
            if(totalPrimesSpan) totalPrimesSpan.textContent = 'Er';
            if(totalAvancesSpan) totalAvancesSpan.textContent = 'Er';
        }
    }

    // --- 2. Load Attendance Overview ---
    if (overviewContainer) {
        overviewContainer.innerHTML = '<p>Chargement du statut des employés...</p>';
        
        try {
            const today = getTodayDateString(); 
            
            let deptQuery = supabaseClient.from('departments').select('name').order('name', { ascending: true });
            let empQuery = supabaseClient.from('employees').select('id, name, department_name').order('name', { ascending: true });

            if (currentUserRole === 'manager' && currentUserDepartment) {
                deptQuery = deptQuery.eq('name', currentUserDepartment);
                empQuery = empQuery.eq('department_name', currentUserDepartment);
            }

            // Fetch data
            const [
                { data: departments, error: deptError },
                { data: employees, error: empError },
                { data: records, error: recError }
            ] = await Promise.all([
                deptQuery,
                empQuery,
                supabaseClient.from('attendance_records')
                    .select('employee_id, clock_in_time, clock_out_time')
                    .eq('date', today)
            ]);

            if (deptError) throw new Error(`Departments Error: ${deptError.message}`);
            if (empError) throw new Error(`Employees Error: ${empError.message}`);
            if (recError) throw new Error(`Attendance Error: ${recError.message}`);

            overviewContainer.innerHTML = ''; 
            let overviewHtml = ''; // Use string builder

            if (departments.length === 0) {
                overviewContainer.innerHTML = '<p>Aucun département trouvé.</p>';
                return;
            }

            // Find all employees who are currently clocked IN 
            const presentEmployeeIds = new Set();
            records.forEach(rec => {
                if (rec.clock_in_time && !rec.clock_out_time) {
                    presentEmployeeIds.add(rec.employee_id);
                }
            });

            // Build the HTML for each department
            departments.forEach(dept => {
                const shopEmployees = employees.filter(emp => emp.department_name === dept.name);

                let listHtml = '<ul class="employee-status-list">';
                if (shopEmployees.length === 0) {
                    listHtml += '<li>Aucun employé</li>';
                } else {
                    shopEmployees.forEach(emp => {
                        const isPresent = presentEmployeeIds.has(emp.id);
                        const statusClass = isPresent ? 'status-present-icon' : 'status-absent-icon';
                        listHtml += `
                            <li>
                                <span class="status-icon ${statusClass}"></span>
                                ${emp.name}
                            </li>
                        `;
                    });
                }
                listHtml += '</ul>';

                overviewHtml += `
                    <div class="shop-attendance-box">
                        <h3>${dept.name}</h3>
                        ${listHtml}
                    </div>
                `;
            });
            overviewContainer.innerHTML = overviewHtml; // Single DOM update

        } catch (error) {
            console.error("Error loading dashboard attendance overview:", error.message);
            overviewContainer.innerHTML = '<p style="color: red;">Erreur lors du chargement du statut de présence.</p>';
        }
    }
}
// === END OF DASHBOARD FUNCTIONS ===


// =================================================================
// --- RUNS WHEN THE WEBSITE IS LOADED ---
// =================================================================
document.addEventListener("DOMContentLoaded", async () => {

    // --- SECURITY CHECK (RUN FIRST!) ---
    await securityCheck();
    
    // --- LOGIN FORM LOGIC ---
    const loginForm = document.getElementById("loginForm");
    if (loginForm) {
        loginForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const email = document.getElementById("email").value;
            const password = document.getElementById("password").value;
            try {
                const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
                if (error) {
                    console.error("Error logging in:", error.message);
                    alert("Login Failed: " + error.message);
                } else {
                    await createLogEntry('LOGIN', 'Utilisateur connecté.');
                    window.location.href = "dashboard.html"; 
                }
            } catch (error) {
                console.error("An unexpected error happened:", error.message);
                alert("An unexpected login error occurred.");
            }
        });
    }

    // --- LOGOUT BUTTON LOGIC ---
    const logoutButton = document.getElementById("logoutButton");
    if (logoutButton) {
        logoutButton.addEventListener("click", async (event) => {
            event.preventDefault();
            try {
                const { error } = await supabaseClient.auth.signOut();
                if (error) {
                    console.error("Error logging out:", error.message);
                    alert("Logout failed. Please try again.");
                } else {
                    await createLogEntry('LOGOUT', 'Utilisateur déconnecté.');
                    alert("You have been logged out.");
                    window.location.href = "index.html"; 
                }
            } catch(error) {
                 console.error("An unexpected error happened during logout:", error.message);
                 alert("An unexpected logout error occurred.");
            }
        });
    }

    // === DEPARTMENTS PAGE LOGIC ===
    const dept_showAddFormButton = document.getElementById("showAddDepartmentForm"); const dept_addFormContainer = document.getElementById("addDepartmentForm"); const dept_Form = document.getElementById("departmentForm"); const dept_Table = document.getElementById("departmentsTable"); const dept_editModal = document.getElementById("editModalBackdrop"); const dept_editForm = document.getElementById("editDepartmentForm"); const dept_cancelEditButton = document.getElementById("cancelEditButton");
    if (dept_showAddFormButton) { dept_showAddFormButton.addEventListener("click", () => { if(dept_addFormContainer) dept_addFormContainer.style.display = "block"; if(dept_showAddFormButton) dept_showAddFormButton.style.display = "none"; }); }
    if (dept_Form) { dept_Form.addEventListener("submit", async (event) => { event.preventDefault(); const departmentName = document.getElementById("departmentName").value; try { const { error } = await supabaseClient.from('departments').insert([ { name: departmentName } ]); if (error) { alert("Erreur: Le département n'a pas pu être sauvegardé."); } else { 
        await createLogEntry('DEPARTEMENT AJOUTÉ', `Nom: ${departmentName}`);
        alert("Département sauvegardé avec succès!"); dept_Form.reset(); if(dept_addFormContainer) dept_addFormContainer.style.display = "none"; if(dept_showAddFormButton) dept_showAddFormButton.style.display = "block"; fetchDepartments(); } } catch (error) { alert("Une erreur inattendue est survenue."); } }); }
    if (dept_Table) { dept_Table.addEventListener("click", async (event) => { const editDepartmentIdInput = document.getElementById("editDepartmentId"); const editDepartmentNameInput = document.getElementById("editDepartmentName"); if (event.target.classList.contains('btn-delete')) { const departmentName = event.target.dataset.id; if (confirm("Êtes-vous sûr de vouloir supprimer ce département ?")) { try { const { error } = await supabaseClient.from('departments').delete().eq('name', departmentName); if (error) { alert("Erreur: Le département n'a pas pu être supprimé."); } else { 
        await createLogEntry('DEPARTEMENT SUPPRIMÉ', `Nom: ${departmentName}`);
        alert("Département supprimé avec succès!"); fetchDepartments(); } } catch (error) { alert("Une erreur inattendue est survenue."); } } } if (event.target.classList.contains('btn-edit')) { const currentName = event.target.dataset.id; if(editDepartmentIdInput) editDepartmentIdInput.value = currentName; if(editDepartmentNameInput) editDepartmentNameInput.value = currentName; if(dept_editModal) dept_editModal.style.display = "flex"; } }); }
    if (dept_editForm) { dept_editForm.addEventListener("submit", async (event) => { event.preventDefault(); const newName = document.getElementById("editDepartmentName").value; const oldName = document.getElementById("editDepartmentId").value; try { const { error } = await supabaseClient.from('departments').update({ name: newName }).eq('name', oldName); if (error) { alert("Erreur: Le département n'a pas pu être mis à jour."); } else { 
        await createLogEntry('DEPARTEMENT MODIFIÉ', `Ancien nom: ${oldName}, Nouveau nom: ${newName}`);
        alert("Département mis à jour avec succès!"); if(dept_editModal) dept_editModal.style.display = "none"; fetchDepartments(); } } catch (error) { alert("Une erreur inattendue est survenue."); } }); }
    if (dept_cancelEditButton) { dept_cancelEditButton.addEventListener("click", () => { if(dept_editModal) dept_editModal.style.display = "none"; }); }

    // === EMPLOYEES PAGE LOGIC ===
    const emp_showAddFormButton = document.getElementById("showAddEmployeeForm"); const emp_addFormContainer = document.getElementById("addEmployeeForm"); const emp_Form = document.getElementById("employeeForm"); const emp_Table = document.getElementById("employeesTable"); const emp_editModal = document.getElementById("editEmployeeModal"); const emp_editForm = document.getElementById("editEmployeeForm"); const emp_cancelEditButton = document.getElementById("cancelEmployeeEdit");
    if (emp_showAddFormButton) { emp_showAddFormButton.addEventListener("click", () => { if(emp_addFormContainer) emp_addFormContainer.style.display = "block"; if(emp_showAddFormButton) emp_showAddFormButton.style.display = "none"; }); }
    if (emp_Form) { emp_Form.addEventListener("submit", async (event) => { event.preventDefault(); const name = document.getElementById("employeeName").value; const phone = document.getElementById("employeePhone").value; const dob = document.getElementById("employeeDob").value; const rate = document.getElementById("employeeHourlyRate").value; const dept = document.getElementById("employeeDepartment").value; const newEmployee = { name: name, phone_number: phone || null, dob: dob || null, hourly_rate: rate || null, department_name: dept || null }; try { const { error } = await supabaseClient.from('employees').insert([newEmployee]); if (error) { console.error("Error saving employee:", error.message); alert("Erreur: L'employé n'a pas pu être sauvegardé."); } else { 
        await createLogEntry('EMPLOYÉ AJOUTÉ', `Nom: ${name}, Dept: ${dept}`);
        alert("Employé sauvegardé avec succès!"); emp_Form.reset(); if(emp_addFormContainer) emp_addFormContainer.style.display = "none"; if(emp_showAddFormButton) emp_showAddFormButton.style.display = "block"; fetchEmployees(); } } catch (error) { console.error("Unexpected error:", error.message); alert("Une erreur inattendue est survenue."); } }); }
    if (emp_Table) { emp_Table.addEventListener("click", async (event) => { if (event.target.classList.contains('btn-delete')) { const employeeId = event.target.dataset.id; const employeeName = event.target.closest('tr').dataset.name; if (confirm("Êtes-vous sûr de vouloir supprimer cet employé ?")) { try { const { error } = await supabaseClient.from('employees').delete().eq('id', employeeId); if (error) { console.error("Error deleting employee:", error.message); alert("Erreur: L'employé n'a pas pu être supprimé."); } else { 
        await createLogEntry('EMPLOYÉ SUPPRIMÉ', `Nom: ${employeeName} (ID: ${employeeId})`);
        alert("Employé supprimé avec succès!"); fetchEmployees(); } } catch (error) { console.error("Unexpected error:", error.message); alert("Une erreur inattendue est survenue."); } } } if (event.target.classList.contains('btn-edit')) { const row = event.target.closest('tr'); if(row) { document.getElementById('editEmployeeId').value = row.dataset.id; document.getElementById('editEmployeeName').value = row.dataset.name; document.getElementById('editEmployeePhone').value = row.dataset.phone; document.getElementById('editEmployeeDob').value = row.dataset.dob; document.getElementById('editEmployeeHourlyRate').value = row.dataset.rate; document.getElementById('editEmployeeDepartment').value = row.dataset.department; if(emp_editModal) emp_editModal.style.display = "flex"; } } }); }
    if (emp_editForm) { emp_editForm.addEventListener("submit", async (event) => { event.preventDefault(); const employeeId = document.getElementById('editEmployeeId').value; const name = document.getElementById("editEmployeeName").value; const phone = document.getElementById("editEmployeePhone").value; const dob = document.getElementById("editEmployeeDob").value; const rate = document.getElementById("editEmployeeHourlyRate").value; const dept = document.getElementById("editEmployeeDepartment").value; const updatedEmployee = { name: name, phone_number: phone || null, dob: dob || null, hourly_rate: rate || null, department_name: dept || null }; try { const { error } = await supabaseClient.from('employees').update(updatedEmployee).eq('id', employeeId); if (error) { console.error("Error updating employee:", error.message); alert("Erreur: L'employé n'a pas pu être mis à jour."); } else { 
        await createLogEntry('EMPLOYÉ MODIFIÉ', `Nom: ${name}, Dept: ${dept}`);
        alert("Employé mis à jour avec succès!"); if(emp_editModal) emp_editModal.style.display = "none"; fetchEmployees(); } } catch (error) { console.error("Unexpected error:", error.message); alert("Une erreur inattendue est survenue."); } }); }
    if (emp_cancelEditButton) { emp_cancelEditButton.addEventListener("click", () => { if(emp_editModal) emp_editModal.style.display = "none"; }); }

    // === SALARY PAGE LOGIC ===
    const salaryEmployeeSelect = document.getElementById("salaryEmployeeSelect");
    const salaryCalculationForm = document.getElementById("salaryCalculationForm");
    const salaryResultsDiv = document.getElementById("salaryResults");
    const singleEmployeeDetailsDiv = document.getElementById("singleEmployeeSalaryDetails");
    const allEmployeesSummaryDiv = document.getElementById("allEmployeesSalarySummary");
    const employeeInfoDisplay = document.getElementById("employeeInfoDisplay");
    const totalHoursWorkedSpan = document.getElementById("totalHoursWorked");
    const salaireBrutSpan = document.getElementById("salaireBrut");
    const retenueDisplaySpan = document.getElementById("retenueDisplay");
    const primeDisplaySpan = document.getElementById("primeDisplay");
    const netAPayerSpan = document.getElementById("netAPayer");
    const allEmployeesSalaryBody = document.getElementById("allEmployeesSalaryBody");
    const exportSalaryReportBtn = document.getElementById("exportSalaryReportBtn");

    if (salaryEmployeeSelect) {
        salaryEmployeeSelect.addEventListener("change", (event) => {
            const selectedEmployeeId = event.target.value;
            getEmployeeHourlyRate(selectedEmployeeId);
            if (salaryResultsDiv) salaryResultsDiv.style.display = 'none';
        });
    }
    if (salaryCalculationForm) {
        salaryCalculationForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const selectedEmployeeValue = salaryEmployeeSelect.value;
            const startDate = document.getElementById("salaryStartDate").value;
            const endDate = document.getElementById("salaryEndDate").value;
            const employeeName = selectedEmployeeValue === 'all' ? 'Tous les employés' : salaryEmployeeSelect.selectedOptions[0].text;

            if (!selectedEmployeeValue) { alert("Veuillez sélectionner un employé ou 'Tous'."); return; }
            if (!startDate || !endDate || new Date(endDate) < new Date(startDate)) { alert("Veuillez sélectionner des dates valides."); return; }

            // RLS check is implicit here, as only Admins can access this page
            await createLogEntry('SALAIRE CALCULÉ', `Calcul du salaire pour ${employeeName} du ${startDate} au ${endDate}`);

            if (salaryResultsDiv) salaryResultsDiv.style.display = "block";
            if (singleEmployeeDetailsDiv) singleEmployeeDetailsDiv.style.display = 'none';
            if (allEmployeesSummaryDiv) allEmployeesSummaryDiv.style.display = 'none';

            if (selectedEmployeeValue === 'all') {
                if (allEmployeesSalaryBody) allEmployeesSalaryBody.innerHTML = '<tr><td colspan="6">Calcul en cours...</td></tr>';
                if (allEmployeesSummaryDiv) allEmployeesSummaryDiv.style.display = 'block';

                try {
                    const { data: employees, error: empError } = await supabaseClient.from('employees').select('id, name, hourly_rate');
                    if (empError) throw empError;
                    const { data: attendanceRecords, error: attError } = await supabaseClient.from('attendance_records').select('employee_id, clock_in_time, clock_out_time').gte('date', startDate).lte('date', endDate);
                    if (attError) throw attError;
                    const { data: bdItems, error: bdError } = await supabaseClient.from('bonuses_deductions').select('employee_id, type, amount, status').in('status', ['a_payer', 'non_rembourse']);
                    if (bdError) throw bdError;

                    if (allEmployeesSalaryBody) allEmployeesSalaryBody.innerHTML = '';
                    if (employees.length === 0) { if (allEmployeesSalaryBody) allEmployeesSalaryBody.innerHTML = '<tr><td colspan="6">Aucun employé trouvé.</td></tr>'; return; }

                    employees.forEach(emp => {
                        const rate = parseFloat(emp.hourly_rate) || 0;
                        let empTotalHours = 0; let empTotalPrimes = 0; let empTotalRetenues = 0;
                        attendanceRecords.filter(rec => rec.employee_id === emp.id).forEach(rec => { empTotalHours += calculateHoursWorked(rec.clock_in_time, rec.clock_out_time); });
                        bdItems.filter(item => item.employee_id === emp.id).forEach(item => { if (item.type === 'prime') { empTotalPrimes += parseFloat(item.amount) || 0; } else { empTotalRetenues += parseFloat(item.amount) || 0; } });
                        const salaireBrut = empTotalHours * rate;
                        const netAPayer = salaireBrut - empTotalRetenues + empTotalPrimes;
                        const rowHTML = `<tr><td>${emp.name}</td><td>${empTotalHours.toFixed(2)}</td><td>${salaireBrut.toFixed(2)}</td><td>${empTotalRetenues.toFixed(2)}</td><td>${empTotalPrimes.toFixed(2)}</td><td style="font-weight: bold;">${netAPayer.toFixed(2)}</td></tr> `;
                        if (allEmployeesSalaryBody) allEmployeesSalaryBody.innerHTML += rowHTML;
                    });

                } catch (error) { console.error("Error calculating all salaries:", error.message); alert("Erreur lors du calcul des salaires."); if (allEmployeesSalaryBody) allEmployeesSalaryBody.innerHTML = '<tr><td colspan="6" style="color: red;">Erreur de calcul.</td></tr>'; }
            }
            else { // Single Employee Calculation
                if (singleEmployeeDetailsDiv) singleEmployeeDetailsDiv.style.display = 'block';
                const selectedEmployeeId = selectedEmployeeValue;
                const selectedEmployeeName = salaryEmployeeSelect.selectedOptions[0].text;
                const hourlyRate = parseFloat(document.getElementById("selectedEmployeeRate").textContent) || 0;
                if (employeeInfoDisplay) employeeInfoDisplay.innerHTML = `<p><strong>Employé:</strong> ${selectedEmployeeName}</p><p><strong>Taux Horaire:</strong> ${hourlyRate} DA/heure</p>`;
                if (totalHoursWorkedSpan) totalHoursWorkedSpan.textContent = "Calcul..."; if (salaireBrutSpan) salaireBrutSpan.textContent = "Calcul..."; if (retenueDisplaySpan) retenueDisplaySpan.textContent = "Calcul..."; if (primeDisplaySpan) primeDisplaySpan.textContent = "Calcul..."; if (netAPayerSpan) netAPayerSpan.textContent = "Calcul...";
                try {
                    const { data: attendanceRecords, error: attendanceError } = await supabaseClient.from('attendance_records').select('clock_in_time, clock_out_time').eq('employee_id', selectedEmployeeId).gte('date', startDate).lte('date', endDate);
                    if (attendanceError) throw attendanceError;
                    let totalHours = 0;
                    attendanceRecords.forEach(record => { totalHours += calculateHoursWorked(record.clock_in_time, record.clock_out_time); });
                    const { data: bdItems, error: bdError } = await supabaseClient.from('bonuses_deductions').select('type, amount, status').eq('employee_id', selectedEmployeeId).in('status', ['a_payer', 'non_rembourse']);
                    if (bdError) throw bdError;
                    let totalPrimes = 0; let totalRetenues = 0;
                    bdItems.forEach(item => { if (item.type === 'prime') { totalPrimes += parseFloat(item.amount) || 0; } else { totalRetenues += parseFloat(item.amount) || 0; } });
                    const salaireBrut = totalHours * hourlyRate;
                    const netAPayer = salaireBrut - totalRetenues + totalPrimes;
                    if (totalHoursWorkedSpan) totalHoursWorkedSpan.textContent = totalHours.toFixed(2);
                    if (salaireBrutSpan) salaireBrutSpan.textContent = salaireBrut.toFixed(2);
                    if (retenueDisplaySpan) retenueDisplaySpan.textContent = totalRetenues.toFixed(2);
                    if (primeDisplaySpan) primeDisplaySpan.textContent = totalPrimes.toFixed(2);
                    if (netAPayerSpan) netAPayerSpan.textContent = netAPayer.toFixed(2);
                } catch (error) { console.error("Error calculating salary:", error.message); alert("Erreur lors du calcul du salaire."); if (totalHoursWorkedSpan) totalHoursWorkedSpan.textContent = "Erreur"; if (salaireBrutSpan) salaireBrutSpan.textContent = "Erreur"; if (retenueDisplaySpan) retenueDisplaySpan.textContent = "Erreur"; if (primeDisplaySpan) primeDisplaySpan.textContent = "Erreur"; if (netAPayerSpan) netAPayerSpan.textContent = "Erreur"; }
            }
        });
    }
    if (exportSalaryReportBtn) {
        exportSalaryReportBtn.addEventListener('click', () => {
            const selectedEmployeeValue = salaryEmployeeSelect.value;
            const startDate = document.getElementById("salaryStartDate")?.value;
            const endDate = document.getElementById("salaryEndDate")?.value;
            const employeeName = selectedEmployeeValue === 'all' ? 'Tous les employés' : salaryEmployeeSelect.selectedOptions[0].text;
            
            // Logging the export action
            createLogEntry('RAPPORT SALAIRE EXPORTÉ', `Export CSV pour ${employeeName} du ${startDate} au ${endDate}`);

            if (selectedEmployeeValue === 'all') {
                const filename = `Rapport_Salaires_Tous_${startDate || 'debut'}_au_${endDate || 'fin'}.csv`;
                exportTableToCSV('allEmployeesSalaryTable', filename);
            } else {
                const filename = `Rapport_Salaire_${employeeName}_${startDate || 'debut'}_au_${endDate || 'fin'}.csv`;
                exportSingleSalaryToCSV(filename);
            }
        });
    }
    // === END OF SALARY PAGE LOGIC ===


    // === ATTENDANCE FUNCTIONS ===
    const clockingTableBody = document.getElementById("clockingTableBody");
    const attendanceShopFilter = document.getElementById("attendanceShopFilter");
    const attendanceReportForm = document.getElementById("attendanceReportForm");
    const reportResultsContainer = document.getElementById("reportResultsContainer");
    const reportResultsBody = document.getElementById("reportResultsBody");
    const reportTotalHours = document.getElementById("reportTotalHours");
    const exportAttendanceReportBtn = document.getElementById("exportAttendanceReportBtn");

    if (clockingTableBody) {
        clockingTableBody.addEventListener("click", async (event) => {
            const button = event.target;
            const row = button.closest('tr');
            if (!row || (!button.classList.contains('btn-clock-in') && !button.classList.contains('btn-clock-out'))) return;
            const employeeId = row.dataset.employeeId;
            const employeeDepartment = row.dataset.department;
            const employeeName = row.cells[0].textContent;
            const today = getTodayDateString();
            const now = new Date();
            const currentFilter = attendanceShopFilter ? attendanceShopFilter.value : 'all';
            button.disabled = true;

            if (button.classList.contains('btn-clock-in')) {
                try {
                    const { data: lastRecord, error: checkError } = await supabaseClient.from('attendance_records').select('clock_out_time').eq('employee_id', employeeId).eq('date', today).order('clock_in_time', { ascending: false }).limit(1).maybeSingle();
                     if (checkError) throw checkError;
                     if (lastRecord && !lastRecord.clock_out_time) { alert(`${row.cells[0].textContent} est déjà marqué comme entré.`); button.disabled = false; return; }
                    const { error: insertError } = await supabaseClient.from('attendance_records').insert({ employee_id: employeeId, date: today, status: 'Present', department_name: employeeDepartment, clock_in_time: now.toISOString() });
                    if (insertError) throw insertError;
                    await createLogEntry('ENTRÉE (CLOCK-IN)', `Employé: ${employeeName}, Dept: ${employeeDepartment}`);
                    loadClockingSheet(currentFilter);
                } catch (error) { console.error("Error clocking in:", error.message); alert("Erreur: Entrée."); button.disabled = false; }
            }
            if (button.classList.contains('btn-clock-out')) {
                try {
                    const { data: openRecord, error: findError } = await supabaseClient.from('attendance_records').select('id').eq('employee_id', employeeId).eq('date', today).is('clock_out_time', null).order('clock_in_time', { ascending: false }).limit(1).single();
                    if(findError || !openRecord) { alert(`${row.cells[0].textContent} n'est pas marqué comme entré actuellement.`); button.disabled = false; return; }
                    const { error: updateError } = await supabaseClient.from('attendance_records').update({ clock_out_time: now.toISOString() }).eq('id', openRecord.id);
                    if (updateError) throw updateError;
                    await createLogEntry('SORTIE (CLOCK-OUT)', `Employé: ${employeeName}, Dept: ${employeeDepartment}`);
                    loadClockingSheet(currentFilter);
                } catch (error) { console.error("Error clocking out:", error.message); alert("Erreur: Sortie."); button.disabled = false; }
            }
        });
    }
    if (attendanceShopFilter) {
        attendanceShopFilter.addEventListener("change", (event) => {
            const selectedShop = event.target.value;
            loadClockingSheet(selectedShop);
        });
    }
     if (attendanceReportForm) {
        attendanceReportForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const selectedEmployeeId = document.getElementById("reportEmployeeSelect").value;
            const startDate = document.getElementById("reportStartDate").value;
            const endDate = document.getElementById("reportEndDate").value;
            if (!startDate || !endDate || new Date(endDate) < new Date(startDate)) { alert("Veuillez sélectionner des dates valides."); return; }

            // Log the report generation
            const employeeName = document.getElementById("reportEmployeeSelect").selectedOptions[0].text;
            await createLogEntry('RAPPORT PRÉSENCE GÉNÉRÉ', `Rapport pour ${employeeName} du ${startDate} au ${endDate}`);

            if (reportResultsBody) reportResultsBody.innerHTML = '<tr><td colspan="5">Génération du rapport...</td></tr>';
            if (reportTotalHours) reportTotalHours.textContent = '--';
            if (reportResultsContainer) reportResultsContainer.style.display = 'block';
            try {
                let query = supabaseClient.from('attendance_records').select(`*, employees ( name, department_name ) `).gte('date', startDate).lte('date', endDate).order('date', { ascending: true }).order('clock_in_time', { ascending: true });
                
                let employeeFilter = {};
                if (currentUserRole === 'manager' && currentUserDepartment) {
                     employeeFilter = { department_name: currentUserDepartment };
                }

                // Filtering by employee ID takes precedence over department filter in the query
                if (selectedEmployeeId !== 'all') { query = query.eq('employee_id', selectedEmployeeId); }

                const { data: records, error } = await query;
                if (error) { throw error; }

                let filteredRecords = records;
                if (currentUserRole === 'manager' && currentUserDepartment) {
                    filteredRecords = records.filter(record => record.employees.department_name === currentUserDepartment);
                }

                const groupedData = {};
                let grandTotalHours = 0;
                filteredRecords.forEach(record => {
                    if (!record.clock_in_time || !record.clock_out_time) { return; }
                    const key = `${record.employee_id}_${record.date}`;
                    const hours = calculateHoursWorked(record.clock_in_time, record.clock_out_time);
                    if (!groupedData[key]) { groupedData[key] = { employeeName: record.employees ? record.employees.name : 'Inconnu', date: record.date, periods: [], departments: new Set(), dailyTotalHours: 0 }; }
                    groupedData[key].periods.push({ in: formatTime(record.clock_in_time), out: formatTime(record.clock_out_time) });
                    if (record.department_name) { groupedData[key].departments.add(record.department_name); }
                    groupedData[key].dailyTotalHours += hours;
                });
                if (reportResultsBody) reportResultsBody.innerHTML = '';
                const sortedKeys = Object.keys(groupedData).sort();
                if (sortedKeys.length === 0) { if (reportResultsBody) reportResultsBody.innerHTML = '<tr><td colspan="5">Aucun enregistrement complet (Entrée/Sortie) trouvé.</td></tr>'; if (reportTotalHours) reportTotalHours.textContent = '0.00'; return; }
                sortedKeys.forEach(key => {
                    const dayData = groupedData[key];
                    grandTotalHours += dayData.dailyTotalHours;
                    const periodsString = dayData.periods.map(p => `${p.in}-${p.out}`).join(', ');
                    const departmentsString = Array.from(dayData.departments).join(', ') || '--';
                    const rowHTML = `
                        <tr>
                            <td>${dayData.employeeName}</td> <td>${dayData.date}</td> <td>${periodsString}</td>
                            <td>${dayData.dailyTotalHours.toFixed(2)}</td> <td>${departmentsString}</td>
                        </tr> `;
                    if (reportResultsBody) reportResultsBody.innerHTML += rowHTML;
                });
                if (reportTotalHours) reportTotalHours.textContent = grandTotalHours.toFixed(2);
            } catch (error) { console.error("Error generating attendance report:", error.message); if (reportResultsBody) reportResultsBody.innerHTML = '<tr><td colspan="5" style="color: red;">Erreur lors de la génération du rapport.</td></tr>'; if (reportTotalHours) reportTotalHours.textContent = 'Erreur'; }
        });
    }
    if (exportAttendanceReportBtn) {
        exportAttendanceReportBtn.addEventListener('click', () => {
            const startDate = document.getElementById("reportStartDate")?.value;
            const endDate = document.getElementById("reportEndDate")?.value;
            const employeeSelection = document.getElementById("reportEmployeeSelect");
            const employeeName = employeeSelection?.value === 'all' ? 'Tous' : employeeSelection?.selectedOptions[0]?.text || 'Inconnu';
            
            // Logging the export action
            createLogEntry('RAPPORT PRÉSENCE EXPORTÉ', `Export CSV pour ${employeeName} du ${startDate} au ${endDate}`);

            const filename = `Rapport_Presence_${employeeName}_${startDate || 'debut'}_au_${endDate || 'fin'}.csv`;
            exportTableToCSV('reportResultsTable', filename);
        });
    }

    // === TRANSFER PAGE LOGIC ===
    const fromShopSelect = document.getElementById("fromShopSelect"); const employeeToTransferSelect = document.getElementById("employeeToTransferSelect"); const toShopSelect = document.getElementById("toShopSelect"); const confirmTransferButton = document.getElementById("confirmTransferButton"); const transferForm = document.getElementById("transferForm");
    if (fromShopSelect) { 
        // This ensures the initial load runs inside DOMContentLoaded
        if (typeof loadDepartmentsForTransfer === 'function') {
            loadDepartmentsForTransfer();
        }

        fromShopSelect.addEventListener("change", (event) => { 
            const selectedDepartment = event.target.value; 
            if (typeof loadEmployeesForTransfer === 'function') {
                 loadEmployeesForTransfer(selectedDepartment); 
            }
            if (employeeToTransferSelect) employeeToTransferSelect.value = ""; 
            if (toShopSelect) { 
                toShopSelect.innerHTML = '<option value="">-- Sélectionner d\'abord un employé --</option>'; 
                toShopSelect.disabled = true; 
            } 
            if (confirmTransferButton) confirmTransferButton.disabled = true; 
        }); 
    }
    if (employeeToTransferSelect) { employeeToTransferSelect.addEventListener("change", async (event) => { const selectedEmployeeId = event.target.value; const currentDepartment = fromShopSelect ? fromShopSelect.value : ''; if (toShopSelect) { toShopSelect.innerHTML = '<option value="">Chargement...</option>'; toShopSelect.disabled = true; } if (confirmTransferButton) confirmTransferButton.disabled = true; if (!selectedEmployeeId) { if (toShopSelect) toShopSelect.innerHTML = '<option value="">-- Sélectionner d\'abord un employé --</option>'; return; } try { const { data, error } = await supabaseClient.from('departments').select('name').order('name', { ascending: true }); if (error) { console.error("Error reloading departments for 'To' dropdown:", error.message); if (toShopSelect) toShopSelect.innerHTML = '<option value="">Erreur</option>'; return; } if (toShopSelect) toShopSelect.innerHTML = '<option value="">-- Sélectionner le nouveau département --</option>'; data.forEach(department => { if (department.name !== currentDepartment) { const option = `<option value="${department.name}">${department.name}</option>`; if (toShopSelect) toShopSelect.innerHTML += option; } }); if (toShopSelect) toShopSelect.disabled = false; } catch (error) { console.error("Unexpected error reloading 'To' dropdown:", error.message); if (toShopSelect) toShopSelect.innerHTML = '<option value="">Erreur</option>'; } }); }
    if (toShopSelect) { toShopSelect.addEventListener("change", (event) => { const selectedToShop = event.target.value; if (confirmTransferButton) confirmTransferButton.disabled = !selectedToShop; }); }
    if (transferForm) { transferForm.addEventListener("submit", async (event) => { event.preventDefault(); const employeeId = employeeToTransferSelect.value; const newDepartment = toShopSelect.value; const oldDepartment = fromShopSelect.value; if (!employeeId || !newDepartment) { alert("Veuillez sélectionner un employé et un nouveau département."); return; } const employeeName = employeeToTransferSelect.selectedOptions[0].text; if (confirm(`Transférer ${employeeName} vers ${newDepartment} ?`)) { try { const { error } = await supabaseClient.from('employees').update({ department_name: newDepartment }).eq('id', employeeId); if (error) { console.error("Error transferring employee:", error.message); alert("Erreur: Le transfert de l'employé a échoué."); } else { 
        await createLogEntry('EMPLOYÉ TRANSFÉRÉ', `Employé: ${employeeName} de ${oldDepartment} vers ${newDepartment}`);
        alert("Employé transféré avec succès!"); if (fromShopSelect) fromShopSelect.value = ""; if (employeeToTransferSelect) { employeeToTransferSelect.innerHTML = '<option value="">-- Sélectionner d\'abord un département --</option>'; employeeToTransferSelect.disabled = true; } if (toShopSelect) { toShopSelect.innerHTML = '<option value="">-- Sélectionner d\'abord un employé --</option>'; toShopSelect.disabled = true; } if (confirmTransferButton) confirmTransferButton.disabled = true; } } catch (error) { console.error("Unexpected error during transfer:", error.message); alert("Une erreur inattendue est survenue lors du transfert."); } } }); }

    // === BONUS/DEDUCTION PAGE LOGIC (Filter is implemented in fetchBonusesDeductions) ===
    const bdForm = document.getElementById("bonusDeductionForm");
    const bdDateInput = document.getElementById("bdDate");
    const bdTableBody = document.getElementById("bonusesDeductionsTableBody");
    const bdStatusFilter = document.getElementById("bdStatusFilter");
    const editBdModal = document.getElementById("editBdModal");
    const editBdForm = document.getElementById("editBdForm");
    const bd_cancelEditButton = document.getElementById("cancelBdEdit");
    const bd_addFormContainer = document.querySelector('.form-container form#bonusDeductionForm')?.closest('.form-container');
    
    // NOTE: The logic to hide the add form for Managers is removed.
    // Managers now have full access to the add form.


    if (bdDateInput && !bdDateInput.value) { bdDateInput.value = getTodayDateString(); }
    if (bdForm) {
        bdForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const employeeId = document.getElementById("bdEmployeeSelect").value;
            const type = document.getElementById("bdTypeSelect").value;
            const amount = document.getElementById("bdAmount").value;
            const date = document.getElementById("bdDate").value || getTodayDateString();
            const description = document.getElementById("bdDescription").value;
            const employeeName = document.getElementById("bdEmployeeSelect").selectedOptions[0].text;
            let initialStatus = (type === 'prime') ? 'a_payer' : 'non_rembourse';
            const newItem = { employee_id: employeeId, type: type, amount: amount, date: date, description: description || null, status: initialStatus };
            try {
                // RLS will perform the final check if the manager is allowed to add for this employee's department
                const { error } = await supabaseClient.from('bonuses_deductions').insert([newItem]);
                if (error) { throw error; }
                await createLogEntry('PRIME/RETENUE AJOUTÉE', `Type: ${type}, Montant: ${amount}, Employé: ${employeeName}`);
                alert(`${type === 'prime' ? 'Prime' : 'Retenue'} enregistrée!`);
                bdForm.reset(); bdDateInput.value = getTodayDateString();
                fetchBonusesDeductions(bdStatusFilter ? bdStatusFilter.value : 'all');
            } catch (error) { console.error("Error saving bonus/deduction:", error.message); alert(`Erreur: Save failed.`); }
        });
    }
     if (bdTableBody) {
        bdTableBody.addEventListener("click", async (event) => {
            const currentFilterValue = bdStatusFilter ? bdStatusFilter.value : 'all';
            const row = event.target.closest('tr');
            if (!row) return;

            // Allow status change for all authenticated users (Admin/Manager)
            if (event.target.classList.contains('status-cell')) {
                 const itemId = row.dataset.id; const currentType = row.dataset.type; const currentStatus = row.dataset.status;
                 let newStatus = ''; let confirmMessage = '';
                 const employeeName = row.cells[0].textContent;

                 if (currentType === 'prime') { newStatus = (currentStatus === 'a_payer') ? 'paye' : 'a_payer'; confirmMessage = `Marquer ${newStatus === 'payé' ? '"Payé"' : '"À Payer"'}?`; }
                 else { newStatus = (currentStatus === 'non_rembourse') ? 'rembourse' : 'non_rembourse'; confirmMessage = `Marquer ${newStatus === 'remboursé' ? '"Remboursé"' : '"Non Remboursé"'}?`; }
                 
                 // No front-end role check needed here; the RLS policy will enforce security.
                 if (confirm(confirmMessage)) {
                     try { const { error } = await supabaseClient.from('bonuses_deductions').update({ status: newStatus, status_timestamp: new Date().toISOString() }).eq('id', itemId); if (error) { throw error; } 
                        await createLogEntry('STATUT PRIME/RETENUE CHANGÉ', `Employé: ${employeeName}, Ancien: ${currentStatus}, Nouveau: ${newStatus}`);
                        fetchBonusesDeductions(currentFilterValue); }
                     catch (error) { console.error("Error updating status:", error.message); alert("Erreur: Update status."); }
                 }
            }

             if (event.target.classList.contains('btn-delete')) {
                 const itemId = row.dataset.id; const itemType = row.dataset.type;
                 const employeeName = row.cells[0].textContent;
                 if (confirm(`Supprimer ${itemType === 'prime' ? 'cette prime' : 'cette retenue'} ?`)) {
                    // RLS performs the final security check here
                    try { const { error } = await supabaseClient.from('bonuses_deductions').delete().eq('id', itemId); if (error) { throw error; } 
                        await createLogEntry('PRIME/RETENUE SUPPRIMÉE', `Employé: ${employeeName}, Type: ${itemType}, ID: ${itemId}`);
                        alert(`${itemType === 'prime' ? 'Prime' : 'Retenue'} supprimée!`); fetchBonusesDeductions(currentFilterValue); }
                    catch (error) { console.error("Error deleting bonus/deduction:", error.message); alert(`Erreur: Delete failed.`); }
                 }
            }
            if (event.target.classList.contains('btn-edit')) {
                const editBdId = document.getElementById('editBdId');
                const editBdNameDisplay = document.getElementById('editBdEmployeeNameDisplay');
                const editBdType = document.getElementById('editBdTypeSelect');
                const editBdAmount = document.getElementById('editBdAmount');
                const editBdDate = document.getElementById('editBdDate');
                const editBdDesc = document.getElementById('editBdDescription');
                if(editBdId) editBdId.value = row.dataset.id;
                if(editBdNameDisplay) editBdNameDisplay.textContent = row.dataset.employeeName || 'Inconnu';
                if(editBdType) editBdType.value = row.dataset.type;
                if(editBdAmount) editBdAmount.value = row.dataset.amount;
                if(editBdDate) editBdDate.value = row.dataset.date;
                if(editBdDesc) editBdDesc.value = row.dataset.description;
                if (editBdModal) { editBdModal.style.display = "flex"; }
            }
        });
    }
    if (bdStatusFilter) {
        bdStatusFilter.addEventListener('change', (event) => {
            const selectedStatus = event.target.value;
            fetchBonusesDeductions(selectedStatus);
        });
    }
    if (editBdForm) {
        editBdForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const currentFilterValue = bdStatusFilter ? bdStatusFilter.value : 'all';
            const itemId = document.getElementById('editBdId').value;
            const newType = document.getElementById('editBdTypeSelect').value;
            const newAmount = document.getElementById('editBdAmount').value;
            const newDate = document.getElementById('editBdDate').value;
            const newDescription = document.getElementById('editBdDescription').value;
            const employeeName = document.getElementById('editBdEmployeeNameDisplay').textContent;
             const updatedItem = { type: newType, amount: newAmount, date: newDate, description: newDescription || null };
            try {
                const { data: originalItem, error: fetchError } = await supabaseClient.from('bonuses_deductions').select('type, status').eq('id', itemId).single();
                if (fetchError) throw fetchError;
                if (originalItem.type !== newType) {
                    updatedItem.status = (newType === 'prime') ? 'a_payer' : 'non_rembourse';
                    updatedItem.status_timestamp = null;
                } else {
                     updatedItem.status = originalItem.status;
                }
                // RLS performs the final security check here
                const { error: updateError } = await supabaseClient.from('bonuses_deductions').update(updatedItem).eq('id', itemId);
                if (updateError) { throw error; }
                await createLogEntry('PRIME/RETENUE MODIFIÉE', `Employé: ${employeeName}, Montant: ${newAmount}, Type: ${newType}`);
                alert("Mise à jour réussie!");
                if (editBdModal) { editBdModal.style.display = "none"; }
                fetchBonusesDeductions(currentFilterValue);
            } catch (error) { console.error("Error updating bonus/deduction:", error.message); alert("Erreur lors de la mise à jour."); }
        });
    }
    if (bd_cancelEditButton) {
        bd_cancelEditButton.addEventListener("click", () => {
            editBdModal.style.display = "none";
        });
    }

    // === SETTINGS PAGE LOGIC ===
    const addUserForm = document.getElementById("addUserForm");
    const usersTable = document.getElementById("usersTable");
    const editRoleModal = document.getElementById("editRoleModal");
    const editRoleForm = document.getElementById("editRoleForm");
    const cancelRoleEdit = document.getElementById("cancelRoleEdit");
    const newUserRoleDropdown = document.getElementById("newUserRole");
    const newUserDepartmentDropdown = document.getElementById("newUserDepartment");
    const editUserRoleDropdown = document.getElementById("editUserRole");
    const editUserDepartmentDropdown = document.getElementById("editUserDepartment");

    // Populate department dropdowns (new user and edit user modals)
    async function populateDepartmentDropdowns() {
        if (!newUserDepartmentDropdown && !editUserDepartmentDropdown) return;
        try {
            const { data, error } = await supabaseClient.from('departments').select('name').order('name', { ascending: true });
             if (error) throw error;
            let optionsHtml = '<option value="">-- Sélectionner --</option>';
            data.forEach(dept => { optionsHtml += `<option value="${dept.name}">${dept.name}</option>`; });
            if(newUserDepartmentDropdown) newUserDepartmentDropdown.innerHTML = optionsHtml;
            if(editUserDepartmentDropdown) editUserDepartmentDropdown.innerHTML = optionsHtml;
        } catch (error) {
            console.error("Error loading departments for user management:", error.message);
        }
    }
    if(newUserDepartmentDropdown || editUserDepartmentDropdown) populateDepartmentDropdowns();

    // Add User Form Submission
    if (addUserForm) {
        addUserForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const email = document.getElementById("newUserEmail").value;
            const password = document.getElementById("newUserPassword").value;
            const role = newUserRoleDropdown.value;
            const dept = newUserDepartmentDropdown ? newUserDepartmentDropdown.value : null;

            // Validation: Manager role must have a department assigned
            if (role === 'manager' && !dept) {
                 alert("Un Manager doit être assigné à un Département.");
                 return;
            }
            
            try {
                // 1. Create user in Supabase Auth
                const { data: authData, error: authError } = await supabaseClient.auth.signUp({ email, password });
                if (authError) throw authError;
                
                // 2. Insert user role and department into our custom 'users' table
                const userId = authData.user.id;
                const { error: userError } = await supabaseClient
                    .from('users')
                    .insert([{ id: userId, email: email, role: role, department_name: dept }]);

                if (userError) {
                    throw userError;
                }
                
                await createLogEntry('UTILISATEUR AJOUTÉ', `Email: ${email}, Rôle: ${role.toUpperCase()}, Dept: ${dept || 'N/A'}`, email, role);
                alert(`Utilisateur ${email} créé avec le rôle ${role.toUpperCase()}!`);
                addUserForm.reset();
                fetchUsers();
            } catch (error) {
                console.error("Error adding user:", error.message);
                alert("Erreur lors de l'ajout de l'utilisateur: " + error.message);
            }
        });
    }
    
    // User Table Actions (Edit/Delete)
    if (usersTable) {
        usersTable.addEventListener("click", async (event) => {
            const row = event.target.closest('tr');
            if (!row) return;
            const userId = row.dataset.id;
            const userEmail = row.dataset.email;
            const currentRole = row.dataset.role;
            const currentDepartment = row.dataset.department;

            if (event.target.classList.contains('btn-edit-role')) {
                document.getElementById('editUserId').value = userId;
                document.getElementById('editUserEmailDisplay').textContent = userEmail;
                editUserRoleDropdown.value = currentRole;
                if(editUserDepartmentDropdown) editUserDepartmentDropdown.value = currentDepartment;
                editRoleModal.style.display = "flex";
            }
            
            if (event.target.classList.contains('btn-delete-user')) {
                 if (confirm(`Êtes-vous sûr de vouloir supprimer l'utilisateur ${userEmail}? Cette action est irréversible.`)) {
                     try {
                         const { error: userError } = await supabaseClient.from('users').delete().eq('id', userId);
                         if (userError) throw userError;
                         
                         await createLogEntry('UTILISATEUR SUPPRIMÉ', `Email: ${userEmail}, Rôle: ${currentRole}`, userEmail, currentRole);
                         alert(`Utilisateur ${userEmail} supprimé avec succès!`);
                         fetchUsers();
                     } catch (error) {
                          console.error("Error deleting user:", error.message);
                         alert("Erreur lors de la suppression de l'utilisateur: " + error.message);
                     }
                 }
            }
        });
    }
    
    // Edit Role Form Submission
    if (editRoleForm) {
        editRoleForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const userId = document.getElementById('editUserId').value;
            const newRole = editUserRoleDropdown.value;
            const newDepartment = editUserDepartmentDropdown ? editUserDepartmentDropdown.value : null;
            const userEmail = document.getElementById('editUserEmailDisplay').textContent;

            // Validation: Manager role must have a department assigned
            if (newRole === 'manager' && !newDepartment) {
                 alert("Un Manager doit être assigné à un Département.");
                 return;
            }
            
            try {
                const { error } = await supabaseClient
                    .from('users')
                    .update({ role: newRole, department_name: newDepartment })
                    .eq('id', userId);
                
                if (error) throw error;
                
                await createLogEntry('RÔLE UTILISATEUR MODIFIÉ', `Email: ${userEmail}, Nouveau Rôle: ${newRole.toUpperCase()}, Nouveau Dept: ${newDepartment || 'N/A'}`, userEmail, newRole);
                alert("Rôle mis à jour avec succès!");
                editRoleModal.style.display = "none";
                fetchUsers();
            } catch (error) {
                console.error("Error updating role:", error.message);
                alert("Erreur lors de la mise à jour du rôle: " + error.message);
            }
        });
    }
    
    if (cancelRoleEdit) {
        cancelRoleEdit.addEventListener("click", () => {
            editRoleModal.style.display = "none";
        });
    }

    // --- INITIAL PAGE LOAD FUNCTIONS ---
    await getCurrentUserRoleAndDepartment(); 

    if (document.getElementById('departmentsTable')) fetchDepartments();
    if (document.getElementById('employeeDepartment') || document.getElementById('editEmployeeDepartment')) loadDepartmentsDropdown();
    if (document.getElementById('employeesTable')) fetchEmployees();
    if (document.getElementById('salaryEmployeeSelect')) loadEmployeesDropdownForSalary();
    if (document.getElementById('reportEmployeeSelect')) loadEmployeesDropdownForReport();
    
    // Check for Transfer Page Load 
    if (document.getElementById('fromShopSelect')) {
        loadDepartmentsForTransfer();
        // Load employees automatically if it's a manager's auto-selected department
        if (currentUserRole === 'manager' && currentUserDepartment) {
            loadEmployeesForTransfer(currentUserDepartment);
        }
    }
    
    if (document.getElementById('attendanceShopFilter')) loadDepartmentsForAttendanceFilter();
    if (document.getElementById('clockingTableBody')) loadClockingSheet();
    if (document.getElementById('bdEmployeeSelect')) loadEmployeesDropdownForBD();
    if (document.getElementById('bonusesDeductionsTableBody')) fetchBonusesDeductions('all');
    if (document.getElementById('total-employees')) loadDashboardData(); 
    if (document.getElementById('usersTableBody')) fetchUsers(); 
    if (document.getElementById('logsTableBody')) fetchLogs(); // ADDED LOG FETCH

}); // <-- FINAL CLOSING BRACKET