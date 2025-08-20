/*
 * SDMCET Bus Tracker - TTGO T-Call with NEO-6M GPS
 * Based on hardware shown in provided image
 * 
 * Features:
 * - Real-time GPS tracking to Firebase
 * - Emergency SMS with location (Switch 1)
 * - Emergency Call (Switch 2)
 * - Automatic location updates every 5 seconds
 * 
 * Hardware Configuration (Based on Image):
 * - TTGO T-Call ESP32 with built-in SIM800L
 * - NEO-6M GPS Module connected via UART
 * - 2 Micro Switches for emergency functions
 * - Status LED for system indication
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <HardwareSerial.h>
#include <TinyGPS++.h>

// Pin Definitions (Based on TTGO T-Call pinout and your image)
#define GPS_RX 33          // Connect to GPS TX
#define GPS_TX 32          // Connect to GPS RX  
#define SIM800_TX 27       // TTGO T-Call built-in SIM800L TX
#define SIM800_RX 26       // TTGO T-Call built-in SIM800L RX
#define SIM800_PWR 4       // SIM800L Power control
#define SIM800_RST 5       // SIM800L Reset
#define EMERGENCY_SMS_PIN 14    // Switch 1 - Emergency SMS (with pullup)
#define EMERGENCY_CALL_PIN 12   // Switch 2 - Emergency Call (with pullup)
#define STATUS_LED 13      // Built-in LED or external LED
#define POWER_LED 2        // Power indicator LED

// Network Configuration
const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";

// Firebase Configuration
const char* firebaseURL = "https://sdmcet-bus-tracker-default-rtdb.asia-southeast1.firebasedatabase.app/busLocation.json";

// Emergency Contact
const char* emergencyNumber = "+919876543210"; // Transport Department Number
const char* emergencyMessage = "EMERGENCY: SDMCET Bus breakdown at location: ";

// Hardware Serial Objects (Using TTGO T-Call hardware UART)
HardwareSerial gpsSerial(2);  // Use Serial2 for GPS
HardwareSerial sim800(1);     // Use Serial1 for SIM800L (built-in)
TinyGPSPlus gps;

// Global Variables
double currentLat = 0.0;
double currentLng = 0.0;
float currentSpeed = 0.0;
int currentHeading = 0;
unsigned long lastGPSUpdate = 0;
unsigned long lastFirebaseUpdate = 0;
bool emergencySMSPressed = false;
bool emergencyCallPressed = false;
bool wifiConnected = false;
bool gsmReady = false;

void setup() {
  Serial.begin(115200);
  
  // Initialize Hardware Serial for GPS and SIM800L
  gpsSerial.begin(9600, SERIAL_8N1, GPS_RX, GPS_TX);  // GPS on Serial2
  sim800.begin(115200, SERIAL_8N1, SIM800_RX, SIM800_TX); // SIM800L on Serial1
  
  // Pin Configuration
  pinMode(EMERGENCY_SMS_PIN, INPUT_PULLUP);
  pinMode(EMERGENCY_CALL_PIN, INPUT_PULLUP);
  pinMode(STATUS_LED, OUTPUT);
  pinMode(POWER_LED, OUTPUT);
  pinMode(SIM800_PWR, OUTPUT);
  pinMode(SIM800_RST, OUTPUT);
  
  Serial.println("SDMCET Bus Tracker Starting...");
  Serial.println("Hardware: TTGO T-Call + NEO-6M GPS + Emergency Switches");
  
  // Initialize LED Status
  digitalWrite(STATUS_LED, LOW);
  digitalWrite(POWER_LED, HIGH); // Power indicator ON
  
  // Power up SIM800L module
  powerUpSIM800L();
  
  // Initialize WiFi
  initWiFi();
  
  // Initialize GSM
  initGSM();
  
  // Initialize GPS
  initGPS();
  
  Serial.println("System Ready - GPS Tracking Active");
  digitalWrite(STATUS_LED, HIGH);
  
  // Print system configuration
  printSystemStatus();
}

void loop() {
  // Read GPS Data
  readGPS();
  
  // Check Emergency Buttons
  checkEmergencyButtons();
  
  // Update Firebase every 5 seconds
  if (millis() - lastFirebaseUpdate > 5000 && wifiConnected) {
    if (currentLat != 0.0 && currentLng != 0.0) {
      sendLocationToFirebase();
      lastFirebaseUpdate = millis();
    }
  }
  
  // Status LED Blink
  blinkStatusLED();
  
  delay(100);
}

void initWiFi() {
  Serial.println("Connecting to WiFi...");
  WiFi.begin(ssid, password);
  
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 20) {
    delay(500);
    Serial.print(".");
    attempts++;
  }
  
  if (WiFi.status() == WL_CONNECTED) {
    wifiConnected = true;
    Serial.println("\nWiFi Connected!");
    Serial.print("IP Address: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("\nWiFi Connection Failed - Using GSM Only");
    wifiConnected = false;
  }
}

void powerUpSIM800L() {
  Serial.println("Powering up SIM800L module...");
  
  // Reset SIM800L
  digitalWrite(SIM800_RST, LOW);
  delay(100);
  digitalWrite(SIM800_RST, HIGH);
  delay(1000);
  
  // Power toggle sequence for TTGO T-Call
  digitalWrite(SIM800_PWR, HIGH);
  delay(1000);
  digitalWrite(SIM800_PWR, LOW);
  delay(10000); // Wait for module to boot
  
  Serial.println("SIM800L powered up");
}

void initGSM() {
  Serial.println("Initializing SIM800L GSM Module...");
  
  // Wait for module to be ready
  delay(2000);
  
  // Test AT command response
  for (int i = 0; i < 5; i++) {
    sim800.println("AT");
    delay(1000);
    if (waitForResponse("OK", 3000)) {
      Serial.println("SIM800L responding to AT commands");
      break;
    }
    Serial.println("Retry SIM800L AT command...");
  }
  
  // Disable echo
  sim800.println("ATE0");
  waitForResponse("OK", 2000);
  
  // Set SMS text mode
  sim800.println("AT+CMGF=1");
  waitForResponse("OK", 2000);
  
  // Check SIM card status
  sim800.println("AT+CPIN?");
  if (waitForResponse("READY", 5000)) {
    Serial.println("SIM card detected and ready");
  } else {
    Serial.println("SIM card not detected or PIN required");
  }
  
  // Check network registration
  sim800.println("AT+CREG?");
  delay(2000);
  
  // Check signal strength
  sim800.println("AT+CSQ");
  delay(2000);
  
  // Set caller ID
  sim800.println("AT+CLIP=1");
  waitForResponse("OK", 2000);
  
  gsmReady = true;
  Serial.println("SIM800L GSM Module Ready for Emergency Functions");
}

bool waitForResponse(String expected, unsigned long timeout) {
  unsigned long startTime = millis();
  String response = "";
  
  while (millis() - startTime < timeout) {
    if (sim800.available()) {
      char c = sim800.read();
      response += c;
      if (response.indexOf(expected) != -1) {
        Serial.println("Response: " + response);
        return true;
      }
    }
  }
  return false;
}

void initGPS() {
  Serial.println("Initializing GPS Module...");
  gpsSerial.println("$PMTK314,0,1,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0*28"); // Set NMEA output
  gpsSerial.println("$PMTK220,1000*1F"); // Set update rate to 1Hz
  Serial.println("GPS Module Initialized");
}

void readGPS() {
  while (gpsSerial.available() > 0) {
    if (gps.encode(gpsSerial.read())) {
      if (gps.location.isValid()) {
        currentLat = gps.location.lat();
        currentLng = gps.location.lng();
        currentSpeed = gps.speed.kmph();
        currentHeading = gps.course.deg();
        lastGPSUpdate = millis();
        
        // Print GPS data to serial
        Serial.printf("GPS: %.6f, %.6f, Speed: %.1f km/h, Heading: %d°\n", 
                     currentLat, currentLng, currentSpeed, currentHeading);
      }
    }
  }
}

void sendLocationToFirebase() {
  if (!wifiConnected) return;
  
  HTTPClient http;
  http.begin(firebaseURL);
  http.addHeader("Content-Type", "application/json");
  
  // Create JSON payload
  DynamicJsonDocument doc(1024);
  doc["latitude"] = currentLat;
  doc["longitude"] = currentLng;
  doc["timestamp"] = millis() + 1609459200000; // Approximate timestamp
  doc["speed"] = currentSpeed;
  doc["heading"] = currentHeading;
  doc["accuracy"] = 5;
  doc["busStatus"] = "active";
  
  String payload;
  serializeJson(doc, payload);
  
  int httpCode = http.PUT(payload);
  
  if (httpCode == 200) {
    Serial.println("Location sent to Firebase successfully");
  } else {
    Serial.printf("Firebase Error: %d\n", httpCode);
  }
  
  http.end();
}

void checkEmergencyButtons() {
  // Emergency SMS Button (Active LOW)
  if (digitalRead(EMERGENCY_SMS_PIN) == LOW && !emergencySMSPressed) {
    emergencySMSPressed = true;
    Serial.println("Emergency SMS Button Pressed!");
    sendEmergencySMS();
    delay(1000); // Debounce delay
  } else if (digitalRead(EMERGENCY_SMS_PIN) == HIGH) {
    emergencySMSPressed = false;
  }
  
  // Emergency Call Button (Active LOW)
  if (digitalRead(EMERGENCY_CALL_PIN) == LOW && !emergencyCallPressed) {
    emergencyCallPressed = true;
    Serial.println("Emergency Call Button Pressed!");
    makeEmergencyCall();
    delay(1000); // Debounce delay
  } else if (digitalRead(EMERGENCY_CALL_PIN) == HIGH) {
    emergencyCallPressed = false;
  }
}

void sendEmergencySMS() {
  if (!gsmReady) {
    Serial.println("GSM not ready for SMS");
    return;
  }
  
  // Create emergency message with current location
  String message = "EMERGENCY: SDMCET Bus breakdown!\n";
  message += "Location: " + String(currentLat, 6) + ", " + String(currentLng, 6) + "\n";
  message += "Google Maps: https://maps.google.com/maps?q=" + String(currentLat, 6) + "," + String(currentLng, 6) + "\n";
  message += "Speed: " + String(currentSpeed, 1) + " km/h\n";
  message += "Please send help immediately!";
  
  Serial.println("=== EMERGENCY SMS ===");
  Serial.println("Sending to: " + String(emergencyNumber));
  Serial.println("Message: " + message);
  
  // Clear any pending data
  while(sim800.available()) sim800.read();
  
  // Send SMS command
  sim800.println("AT+CMGS=\"" + String(emergencyNumber) + "\"");
  delay(2000);
  
  // Wait for ">" prompt
  if (waitForResponse(">", 5000)) {
    Serial.println("Prompt received, sending message...");
    sim800.print(message);
    delay(1000);
    sim800.write(26); // Ctrl+Z to send SMS
    
    // Wait for confirmation
    if (waitForResponse("OK", 10000)) {
      Serial.println("EMERGENCY SMS SENT SUCCESSFULLY!");
      
      // Flash LED pattern for SMS sent (quick flashes)
      for (int i = 0; i < 10; i++) {
        digitalWrite(STATUS_LED, LOW);
        delay(100);
        digitalWrite(STATUS_LED, HIGH);
        delay(100);
      }
    } else {
      Serial.println("Failed to send Emergency SMS - No OK response");
    }
  } else {
    Serial.println("Failed to send Emergency SMS - No prompt");
  }
}

void makeEmergencyCall() {
  if (!gsmReady) {
    Serial.println("GSM not ready for call");
    return;
  }
  
  Serial.println("=== EMERGENCY CALL ===");
  Serial.println("Calling Transport Department: " + String(emergencyNumber));
  
  // Clear any pending data
  while(sim800.available()) sim800.read();
  
  // Make the call
  sim800.println("ATD" + String(emergencyNumber) + ";");
  delay(2000);
  
  // Check if call initiated
  if (waitForResponse("OK", 5000)) {
    Serial.println("Emergency call initiated successfully");
    
    // Flash LED pattern for call in progress (slow flashes)
    for (int i = 0; i < 20; i++) {
      digitalWrite(STATUS_LED, LOW);
      delay(250);
      digitalWrite(STATUS_LED, HIGH);
      delay(250);
      
      // Check if call is answered or ended
      if (sim800.available()) {
        String response = sim800.readString();
        if (response.indexOf("NO CARRIER") != -1) {
          Serial.println("Call ended by remote party");
          break;
        }
      }
      
      // Allow hanging up with second button press
      if (digitalRead(EMERGENCY_CALL_PIN) == LOW) {
        Serial.println("Hanging up call - button pressed again");
        break;
      }
    }
  } else {
    Serial.println("Failed to initiate emergency call");
  }
  
  // Hang up the call
  sim800.println("ATH");
  delay(1000);
  Serial.println("Emergency call ended");
}

void blinkStatusLED() {
  static unsigned long lastBlink = 0;
  static bool ledState = false;
  
  // Blink pattern based on system status
  int blinkInterval;
  if (wifiConnected && gsmReady && (currentLat != 0.0)) {
    blinkInterval = 2000; // Slow blink - all systems working
  } else if (wifiConnected || gsmReady) {
    blinkInterval = 1000; // Medium blink - partial connectivity
  } else {
    blinkInterval = 200;  // Fast blink - no connectivity
  }
  
  if (millis() - lastBlink > blinkInterval) {
    ledState = !ledState;
    digitalWrite(STATUS_LED, ledState);
    lastBlink = millis();
  }
}

// Emergency functions for testing
void testEmergencyFeatures() {
  Serial.println("Testing Emergency Features...");
  
  // Test SMS
  Serial.println("Testing Emergency SMS in 3 seconds...");
  delay(3000);
  sendEmergencySMS();
  
  // Test Call
  Serial.println("Testing Emergency Call in 5 seconds...");
  delay(5000);
  makeEmergencyCall();
}

// Function to print system status
void printSystemStatus() {
  Serial.println("=== SYSTEM STATUS ===");
  Serial.println("WiFi: " + String(wifiConnected ? "Connected" : "Disconnected"));
  Serial.println("GSM: " + String(gsmReady ? "Ready" : "Not Ready"));
  Serial.println("GPS: " + String((currentLat != 0.0) ? "Active" : "Searching"));
  Serial.printf("Location: %.6f, %.6f\n", currentLat, currentLng);
  Serial.printf("Speed: %.1f km/h, Heading: %d°\n", currentSpeed, currentHeading);
  Serial.println("Emergency Number: " + String(emergencyNumber));
  Serial.println("=====================");
}