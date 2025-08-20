/**
 * Firebase configuration and initialization
 * Handles real-time database connection for GPS tracking data
 */

// Your Firebase configuration
const firebaseConfig = {
    apiKey: "AIzaSyDJC2Y6u3vQWa1RzKmzkPmZScswJRElupQ",
    authDomain: "sdmcet-bus-tracker.firebaseapp.com",
    databaseURL: "https://sdmcet-bus-tracker-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "sdmcet-bus-tracker",
    storageBucket: "sdmcet-bus-tracker.firebasestorage.app",
    messagingSenderId: "487455810130",
    appId: "1:487455810130:web:08ab1526c2ad13c4c4358b",
    measurementId: "G-81M15B2BYN"
};

// Initialize Firebase
let database;
let busLocationRef;

try {
    // Initialize Firebase app
    if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
    }
    
    // Get database reference
    database = firebase.database();
    
    // Reference to bus location data
    busLocationRef = database.ref('busLocation');
    
    console.log('Firebase initialized successfully');
} catch (error) {
    console.error('Firebase initialization failed:', error);
}

/**
 * Listen for real-time location updates
 * @param {function} callback - Function to call when location updates
 */
function listenForLocationUpdates(callback) {
    if (!busLocationRef) {
        console.error('Firebase not initialized');
        return;
    }

    try {
        busLocationRef.on('value', (snapshot) => {
            const data = snapshot.val();
            if (data) {
                console.log('Location data received:', data);
                
                // Validate data structure
                if (data.latitude && data.longitude) {
                    callback({
                        latitude: parseFloat(data.latitude),
                        longitude: parseFloat(data.longitude),
                        timestamp: data.timestamp || Date.now(),
                        speed: data.speed || 0,
                        heading: data.heading || 0,
                        accuracy: data.accuracy || 0
                    });
                } else {
                    console.warn('Invalid location data received:', data);
                }
            } else {
                console.warn('No location data available');
                callback(null);
            }
        }, (error) => {
            console.error('Error listening for location updates:', error);
            // Call callback with error to update UI
            callback({ error: error.message });
        });
    } catch (error) {
        console.error('Error setting up location listener:', error);
    }
}

/**
 * Stop listening for location updates
 */
function stopLocationUpdates() {
    if (busLocationRef) {
        busLocationRef.off();
        console.log('Stopped listening for location updates');
    }
}

/**
 * Get current location once (without real-time updates)
 * @returns {Promise} - Promise that resolves with location data
 */
function getCurrentLocation() {
    return new Promise((resolve, reject) => {
        if (!busLocationRef) {
            reject(new Error('Firebase not initialized'));
            return;
        }

        busLocationRef.once('value')
            .then((snapshot) => {
                const data = snapshot.val();
                if (data && data.latitude && data.longitude) {
                    resolve({
                        latitude: parseFloat(data.latitude),
                        longitude: parseFloat(data.longitude),
                        timestamp: data.timestamp || Date.now(),
                        speed: data.speed || 0,
                        heading: data.heading || 0,
                        accuracy: data.accuracy || 0
                    });
                } else {
                    resolve(null);
                }
            })
            .catch((error) => {
                console.error('Error getting current location:', error);
                reject(error);
            });
    });
}

/**
 * Check Firebase connection status
 * @returns {Promise<boolean>} - Promise that resolves with connection status
 */
function checkConnection() {
    return new Promise((resolve) => {
        if (!database) {
            resolve(false);
            return;
        }

        const connectedRef = database.ref('.info/connected');
        connectedRef.once('value', (snapshot) => {
            resolve(snapshot.val() === true);
        }).catch(() => {
            resolve(false);
        });
    });
}

/**
 * Initialize connection monitoring
 * @param {function} statusCallback - Function to call when connection status changes
 */
function monitorConnection(statusCallback) {
    if (!database) {
        statusCallback(false);
        return;
    }

    const connectedRef = database.ref('.info/connected');
    connectedRef.on('value', (snapshot) => {
        const connected = snapshot.val() === true;
        console.log('Firebase connection status:', connected ? 'Connected' : 'Disconnected');
        statusCallback(connected);
    });
}

/**
 * Auto-update GPS location every 5 seconds for testing
 * This simulates real GPS hardware updates
 */
let autoUpdateInterval = null;
let currentSimulatedLocation = { lat: 12.9141, lng: 74.8560 };
let simulationRoute = [
    { lat: 12.9141, lng: 74.8560, name: "SDMCET Campus" },
    { lat: 12.915436, lng: 74.855957, name: "Near Campus Gate" },
    { lat: 12.916500, lng: 74.857200, name: "Main Road Junction" },
    { lat: 12.918000, lng: 74.859000, name: "City Center" },
    { lat: 12.914142, lng: 74.856136, name: "Market Area" },
    { lat: 12.907269, lng: 74.844360, name: "Railway Station" },
    { lat: 12.910000, lng: 74.850000, name: "Bus Terminal" },
    { lat: 12.912000, lng: 74.852000, name: "Hospital Junction" }
];
let currentRouteIndex = 0;

/**
 * Start automatic GPS updates every 5 seconds (DEMO MODE ONLY)
 * For production, disable this and use real GPS hardware
 */
function startAutoGPSUpdates() {
    if (autoUpdateInterval) {
        clearInterval(autoUpdateInterval);
    }
    
    console.log('Starting DEMO GPS simulation every 5 seconds...');
    console.log('Note: For production use, disable simulation and use real GPS hardware');
    
    autoUpdateInterval = setInterval(() => {
        updateSimulatedGPSLocation();
    }, 5000); // Update every 5 seconds
    
    // Initial update
    updateSimulatedGPSLocation();
}

/**
 * Stop automatic GPS updates
 */
function stopAutoGPSUpdates() {
    if (autoUpdateInterval) {
        clearInterval(autoUpdateInterval);
        autoUpdateInterval = null;
        console.log('Stopped automatic GPS updates');
    }
}

/**
 * Update simulated GPS location following a route
 */
function updateSimulatedGPSLocation() {
    if (!busLocationRef) {
        console.warn('Firebase not initialized, cannot update GPS location');
        return;
    }
    
    // Get next location in route
    const targetLocation = simulationRoute[currentRouteIndex];
    currentRouteIndex = (currentRouteIndex + 1) % simulationRoute.length;
    
    // Calculate speed (random between 20-60 km/h)
    const speed = Math.floor(Math.random() * 40) + 20;
    
    // Calculate heading to next location
    const nextLocation = simulationRoute[currentRouteIndex];
    const heading = calculateHeading(targetLocation.lat, targetLocation.lng, nextLocation.lat, nextLocation.lng);
    
    // Create GPS data
    const gpsData = {
        latitude: targetLocation.lat,
        longitude: targetLocation.lng,
        timestamp: Date.now(),
        speed: speed,
        heading: heading,
        accuracy: Math.floor(Math.random() * 5) + 2, // 2-7 meters accuracy
        locationName: targetLocation.name
    };
    
    // Update Firebase
    busLocationRef.set(gpsData)
        .then(() => {
            console.log(`GPS updated: ${targetLocation.name} (${targetLocation.lat}, ${targetLocation.lng})`);
        })
        .catch((error) => {
            console.error('Failed to update GPS location:', error);
        });
}

/**
 * Calculate heading between two points
 */
function calculateHeading(lat1, lng1, lat2, lng2) {
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const lat1Rad = lat1 * Math.PI / 180;
    const lat2Rad = lat2 * Math.PI / 180;
    
    const y = Math.sin(dLng) * Math.cos(lat2Rad);
    const x = Math.cos(lat1Rad) * Math.sin(lat2Rad) - Math.sin(lat1Rad) * Math.cos(lat2Rad) * Math.cos(dLng);
    
    let heading = Math.atan2(y, x) * 180 / Math.PI;
    return Math.round((heading + 360) % 360);
}

/**
 * Set custom route for simulation
 */
function setSimulationRoute(newRoute) {
    simulationRoute = newRoute;
    currentRouteIndex = 0;
    console.log('Updated simulation route with', newRoute.length, 'locations');
}

// Export functions for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        listenForLocationUpdates,
        stopLocationUpdates,
        getCurrentLocation,
        checkConnection,
        monitorConnection,
        startAutoGPSUpdates,
        stopAutoGPSUpdates,
        setSimulationRoute
    };
}
