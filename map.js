/**
 * Map functionality for SDMCET Bus Tracker
 * Handles Leaflet OpenStreetMap integration and real-time location display
 */

let map;
let busMarker;
let isTrackingEnabled = true;
let lastKnownLocation = null;

// Default location (Mangalore, Karnataka - approximate location for SDMCET)
const DEFAULT_LOCATION = {
    lat: 12.9141,
    lng: 74.8560
};

// Animated Bus icon configuration for Leaflet
const BUS_ICON = L.divIcon({
    className: 'animated-bus-marker',
    html: `
        <div class="bus-container">
            <div class="bus-icon">
                <svg width="50" height="30" viewBox="0 0 50 30" xmlns="http://www.w3.org/2000/svg">
                    <defs>
                        <linearGradient id="busGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" style="stop-color:#4285f4;stop-opacity:1" />
                            <stop offset="100%" style="stop-color:#1a73e8;stop-opacity:1" />
                        </linearGradient>
                    </defs>
                    <!-- Bus Body -->
                    <rect x="5" y="8" width="35" height="16" rx="3" fill="url(#busGradient)" stroke="white" stroke-width="2"/>
                    <!-- Windows -->
                    <rect x="8" y="11" width="6" height="4" fill="#87ceeb" opacity="0.8"/>
                    <rect x="16" y="11" width="6" height="4" fill="#87ceeb" opacity="0.8"/>
                    <rect x="24" y="11" width="6" height="4" fill="#87ceeb" opacity="0.8"/>
                    <rect x="32" y="11" width="6" height="4" fill="#87ceeb" opacity="0.8"/>
                    <!-- Wheels -->
                    <circle cx="12" cy="26" r="3" fill="#333" stroke="white" stroke-width="1"/>
                    <circle cx="33" cy="26" r="3" fill="#333" stroke="white" stroke-width="1"/>
                    <!-- Front -->
                    <rect x="40" y="12" width="3" height="8" rx="1" fill="url(#busGradient)"/>
                    <!-- Headlights -->
                    <circle cx="42" cy="14" r="1" fill="#fff" opacity="0.9"/>
                    <circle cx="42" cy="18" r="1" fill="#fff" opacity="0.9"/>
                </svg>
                <div class="bus-pulse"></div>
            </div>
            <div class="bus-shadow"></div>
        </div>
    `,
    iconSize: [60, 50],
    iconAnchor: [30, 40],
    popupAnchor: [0, -40]
});

/**
 * Initialize Leaflet Map
 */
function initMap() {
    try {
        // Create map instance
        map = L.map('map').setView([DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lng], 15);

        // Add OpenStreetMap tile layer
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            maxZoom: 19
        }).addTo(map);

        // Initialize bus marker
        initializeBusMarker();

        // Start listening for location updates
        startLocationTracking();

        // Monitor Firebase connection
        if (typeof monitorConnection === 'function') {
            monitorConnection(updateConnectionStatus);
        }

        // Hide loading overlay
        hideLoadingOverlay();

        console.log('Map initialized successfully');
    } catch (error) {
        console.error('Error initializing map:', error);
        showError('Failed to initialize map');
    }
}

/**
 * Initialize bus marker on the map
 */
function initializeBusMarker() {
    busMarker = L.marker([DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lng], {
        icon: BUS_ICON,
        title: 'SDMCET College Bus'
    }).addTo(map);

    // Add click event to marker
    busMarker.on('click', () => {
        showBusInfo();
    });
}

/**
 * Start listening for real-time location updates
 */
function startLocationTracking() {
    if (typeof listenForLocationUpdates === 'function') {
        listenForLocationUpdates((locationData) => {
            if (locationData && !locationData.error) {
                updateBusLocation(locationData);
                updateConnectionStatus(true);
            } else if (locationData && locationData.error) {
                console.error('Location update error:', locationData.error);
                updateConnectionStatus(false);
                showError('Connection to tracking system lost');
            } else {
                console.warn('No location data received');
                updateLocationInfo('No GPS data available', '--', '--', 'No updates');
            }
        });
    } else {
        console.warn('Firebase not configured - using demo mode');
        updateLocationInfo('Demo Mode - Configure Firebase for live tracking', DEFAULT_LOCATION.lat.toFixed(6), DEFAULT_LOCATION.lng.toFixed(6), 'Demo');
    }
}

/**
 * Update bus location on the map
 * @param {Object} locationData - Location data from Firebase
 */
function updateBusLocation(locationData) {
    if (!map || !busMarker) return;

    const { latitude, longitude, timestamp, speed, heading } = locationData;
    const newPosition = [latitude, longitude];

    // Animate marker movement
    animateMarker(busMarker, newPosition);

    // Update last known location
    lastKnownLocation = { lat: latitude, lng: longitude };

    // Center map on bus if tracking is enabled
    if (isTrackingEnabled) {
        map.panTo(newPosition);
    }

    // Update UI with location information
    updateLocationInfo(
        `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`,
        latitude.toFixed(6),
        longitude.toFixed(6),
        formatTimestamp(timestamp)
    );

    // Update speed display
    updateSpeedDisplay(speed);

    // Reverse geocode to get address
    reverseGeocode({ lat: latitude, lng: longitude });

    console.log('Bus location updated:', newPosition);
}

/**
 * Animate marker movement smoothly with rotation and bounce effect
 * @param {L.Marker} marker - Leaflet marker to animate
 * @param {Array} newPosition - New position [lat, lng]
 */
function animateMarker(marker, newPosition) {
    const startPosition = marker.getLatLng();
    if (!startPosition) {
        marker.setLatLng(newPosition);
        addBusTrail(newPosition);
        return;
    }

    const startLat = startPosition.lat;
    const startLng = startPosition.lng;
    const endLat = newPosition[0];
    const endLng = newPosition[1];

    // Calculate bearing/direction for bus rotation
    const bearing = calculateBearing(startLat, startLng, endLat, endLng);
    
    // Add movement trail
    addBusTrail([startLat, startLng]);

    let step = 0;
    const steps = 60; // More steps for smoother animation
    const stepLat = (endLat - startLat) / steps;
    const stepLng = (endLng - startLng) / steps;

    // Add moving animation to marker
    const markerElement = marker.getElement();
    if (markerElement) {
        markerElement.classList.add('bus-moving');
        
        // Rotate bus based on direction
        const busIcon = markerElement.querySelector('.bus-icon');
        if (busIcon) {
            busIcon.style.transform = `rotate(${bearing}deg)`;
        }
    }

    const animate = () => {
        step++;
        const progress = step / steps;
        
        // Easing function for smooth movement
        const easeProgress = easeInOutCubic(progress);
        
        const currentLat = startLat + (stepLat * step);
        const currentLng = startLng + (stepLng * step);
        
        marker.setLatLng([currentLat, currentLng]);

        if (step < steps) {
            requestAnimationFrame(animate);
        } else {
            // Animation complete
            if (markerElement) {
                markerElement.classList.remove('bus-moving');
                markerElement.classList.add('bus-arrived');
                
                // Remove arrived animation after 1 second
                setTimeout(() => {
                    markerElement.classList.remove('bus-arrived');
                }, 1000);
            }
        }
    };

    animate();
}

/**
 * Calculate bearing between two points
 */
function calculateBearing(lat1, lng1, lat2, lng2) {
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const lat1Rad = lat1 * Math.PI / 180;
    const lat2Rad = lat2 * Math.PI / 180;
    
    const y = Math.sin(dLng) * Math.cos(lat2Rad);
    const x = Math.cos(lat1Rad) * Math.sin(lat2Rad) - Math.sin(lat1Rad) * Math.cos(lat2Rad) * Math.cos(dLng);
    
    let bearing = Math.atan2(y, x) * 180 / Math.PI;
    return (bearing + 360) % 360;
}

/**
 * Easing function for smooth animation
 */
function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1;
}

/**
 * Add trail effect showing bus path
 */
function addBusTrail(position) {
    if (!window.busTrail) {
        window.busTrail = [];
        window.busTrailPolyline = null;
    }
    
    window.busTrail.push(position);
    
    // Keep only last 10 positions for trail
    if (window.busTrail.length > 10) {
        window.busTrail.shift();
    }
    
    // Remove existing trail
    if (window.busTrailPolyline) {
        map.removeLayer(window.busTrailPolyline);
    }
    
    // Add new trail polyline
    if (window.busTrail.length > 1) {
        window.busTrailPolyline = L.polyline(window.busTrail, {
            color: '#4285f4',
            weight: 4,
            opacity: 0.6,
            dashArray: '10, 10',
            className: 'bus-trail-animated'
        }).addTo(map);
    }
}

/**
 * Update location information in the UI
 */
function updateLocationInfo(location, lat, lng, timestamp) {
    document.getElementById('currentLocation').textContent = location;
    document.getElementById('latitude').textContent = lat;
    document.getElementById('longitude').textContent = lng;
    document.getElementById('timestamp').textContent = timestamp;
    document.getElementById('lastUpdate').textContent = `Last update: ${timestamp}`;
}

/**
 * Update speed display
 */
function updateSpeedDisplay(speed) {
    const speedElement = document.getElementById('busSpeed');
    if (speedElement) {
        speedElement.textContent = `Speed: ${speed ? speed.toFixed(1) : '0'} km/h`;
    }
}

/**
 * Update connection status
 */
function updateConnectionStatus(connected) {
    const statusIcon = document.getElementById('connectionStatus');
    const statusText = document.getElementById('connectionText');

    if (connected) {
        statusIcon.className = 'fas fa-circle';
        statusIcon.style.color = '#28a745';
        statusText.textContent = 'Connected';
    } else {
        statusIcon.className = 'fas fa-circle';
        statusIcon.style.color = '#dc3545';
        statusText.textContent = 'Disconnected';
    }
}

/**
 * Center map on bus location
 */
function centerMap() {
    if (lastKnownLocation && map) {
        map.setView([lastKnownLocation.lat, lastKnownLocation.lng], 16);
    } else {
        showError('No bus location available');
    }
}

/**
 * Toggle auto-tracking mode
 */
function toggleTracking() {
    isTrackingEnabled = !isTrackingEnabled;
    const trackingBtn = document.getElementById('trackingBtn');
    
    if (isTrackingEnabled) {
        trackingBtn.classList.add('active');
        trackingBtn.title = 'Auto-tracking: ON';
        if (lastKnownLocation) {
            map.setView([lastKnownLocation.lat, lastKnownLocation.lng], map.getZoom());
        }
    } else {
        trackingBtn.classList.remove('active');
        trackingBtn.title = 'Auto-tracking: OFF';
    }
}

/**
 * Show bus information in popup
 */
function showBusInfo() {
    if (lastKnownLocation) {
        const content = `
            <div style="padding: 10px;">
                <h3>SDMCET College Bus</h3>
                <p><strong>Location:</strong> ${lastKnownLocation.lat.toFixed(6)}, ${lastKnownLocation.lng.toFixed(6)}</p>
                <p><strong>Last Update:</strong> ${document.getElementById('timestamp').textContent}</p>
                <p><strong>Status:</strong> ${document.getElementById('connectionText').textContent}</p>
            </div>
        `;
        busMarker.bindPopup(content).openPopup();
    }
}

/**
 * Reverse geocode coordinates to get readable address using Nominatim
 */
function reverseGeocode(position) {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${position.lat}&lon=${position.lng}&zoom=18&addressdetails=1`;
    
    fetch(url)
        .then(response => response.json())
        .then(data => {
            if (data && data.display_name) {
                document.getElementById('currentLocation').textContent = data.display_name;
            }
        })
        .catch(error => {
            console.warn('Reverse geocoding failed:', error);
            document.getElementById('currentLocation').textContent = `${position.lat.toFixed(6)}, ${position.lng.toFixed(6)}`;
        });
}

/**
 * Format timestamp for display
 */
function formatTimestamp(timestamp) {
    if (!timestamp) return 'Unknown';
    
    const date = new Date(timestamp);
    return date.toLocaleString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });
}

/**
 * Hide loading overlay
 */
function hideLoadingOverlay() {
    const overlay = document.getElementById('loadingOverlay');
    if (overlay) {
        overlay.style.display = 'none';
    }
}

/**
 * Show error message
 */
function showError(message) {
    console.error(message);
    // You can implement a toast notification or modal here
    alert(message);
}

/**
 * Handle map initialization errors
 */
function handleMapError() {
    console.error('Leaflet map failed to load');
    hideLoadingOverlay();
    showError('Failed to load map. Please check your internet connection and try again.');
}

// Export functions for global access
window.initMap = initMap;
window.centerMap = centerMap;
window.toggleTracking = toggleTracking;
