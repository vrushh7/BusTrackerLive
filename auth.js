/**
 * Authentication module for SDMCET Bus Tracker
 * Handles user login, logout, and session management
 */

// Hardcoded credentials as per requirements
const CREDENTIALS = {
    username: 'sdmcet',
    passwords: {
        user: 'user',
        admin: 'admin'
    }
};

/**
 * Authenticate user with provided credentials
 * @param {string} username - Username input
 * @param {string} password - Password input
 * @param {string} role - Selected role (user/admin)
 * @returns {boolean} - Authentication success status
 */
function authenticateUser(username, password, role) {
    // Validate inputs
    if (!username || !password || !role) {
        console.warn('Authentication failed: Missing credentials');
        return false;
    }

    // Check username
    if (username.toLowerCase() !== CREDENTIALS.username.toLowerCase()) {
        console.warn('Authentication failed: Invalid username');
        return false;
    }

    // Check password based on role
    if (password !== CREDENTIALS.passwords[role]) {
        console.warn('Authentication failed: Invalid password for role', role);
        return false;
    }

    // Store login details in Firebase (if available)
    storeLoginDetails(username, role);

    console.log('Authentication successful for role:', role);
    return true;
}

/**
 * Store login details in Firebase
 * @param {string} username - Username
 * @param {string} role - User role
 */
function storeLoginDetails(username, role) {
    // Check if Firebase is available
    if (typeof firebase !== 'undefined' && firebase.database) {
        try {
            const database = firebase.database();
            const loginRef = database.ref('loginHistory');
            
            // Create login record
            const loginRecord = {
                username: username,
                role: role,
                timestamp: Date.now(),
                loginTime: new Date().toISOString(),
                userAgent: navigator.userAgent,
                sessionId: generateSessionId()
            };

            // Push to Firebase
            loginRef.push(loginRecord);
            
            // Also update current user status
            const currentUserRef = database.ref('currentUsers/' + username + '_' + role);
            currentUserRef.set({
                username: username,
                role: role,
                lastActivity: Date.now(),
                status: 'online'
            });

            console.log('Login details stored in Firebase');
        } catch (error) {
            console.warn('Failed to store login details in Firebase:', error);
        }
    }
}

/**
 * Generate unique session ID
 * @returns {string} - Session ID
 */
function generateSessionId() {
    return 'session_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

/**
 * Check if user is currently authenticated
 * @returns {boolean} - Authentication status
 */
function isAuthenticated() {
    const isLoggedIn = sessionStorage.getItem('isLoggedIn');
    const userRole = sessionStorage.getItem('userRole');
    
    return isLoggedIn === 'true' && (userRole === 'user' || userRole === 'admin');
}

/**
 * Get current user role
 * @returns {string|null} - User role or null if not authenticated
 */
function getUserRole() {
    if (!isAuthenticated()) {
        return null;
    }
    return sessionStorage.getItem('userRole');
}

/**
 * Logout user and clear session
 */
function logoutUser() {
    const username = sessionStorage.getItem('userRole');
    const role = sessionStorage.getItem('userRole');
    
    // Update Firebase status (if available)
    if (typeof firebase !== 'undefined' && firebase.database) {
        try {
            const database = firebase.database();
            const currentUserRef = database.ref('currentUsers/' + sessionStorage.getItem('username') + '_' + role);
            currentUserRef.update({
                status: 'offline',
                logoutTime: Date.now()
            });
        } catch (error) {
            console.warn('Failed to update logout status in Firebase:', error);
        }
    }
    
    sessionStorage.clear();
    console.log('User logged out successfully');
}

/**
 * Check authentication and redirect if necessary
 * Call this function on protected pages
 */
function requireAuth() {
    if (!isAuthenticated()) {
        console.warn('Access denied: User not authenticated');
        window.location.href = 'index.html';
        return false;
    }
    return true;
}

// Export functions for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        authenticateUser,
        isAuthenticated,
        getUserRole,
        logoutUser,
        requireAuth
    };
}
