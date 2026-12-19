// Select the board in Arduino IDE. The second sync byte identifies its ADC.
#if defined(ARDUINO_AVR_MEGA2560)
// Mega 2560 R3: each 5 V Pill OUT goes directly to its own analog input.
const uint8_t pins[] = {A0, A1, A2, A3, A4, A5, A6, A7};
constexpr uint8_t BOARD_TAG = 0x4D;
constexpr uint32_t BAUD = 115200; // 11,520 bytes/s at 8N1
#elif defined(CONFIG_IDF_TARGET_ESP32S3)
// ESP32-S3: use a divider on EACH 5 V OUT. Never wire it directly to a GPIO.
const uint8_t pins[] = {1, 2, 4, 5, 6, 7, 8, 9}; // ADC1, skip strapping pin GPIO3
constexpr uint8_t BOARD_TAG = 0x58;
constexpr uint32_t BAUD = 230400;
#else
#error Select Arduino Mega or Mega 2560 (ATmega2560) or ESP32S3 Dev Module.
#endif

constexpr uint32_t PERIOD_US = 2000; // 500 scans/s, 10,500 bytes/s
uint32_t nextScan;
uint16_t sequence = 0;

void setup() {
  Serial.begin(BAUD);
#if defined(ARDUINO_AVR_MEGA2560)
  analogReference(DEFAULT); // AVcc, 10-bit samples (0–1023)
#else
  analogReadResolution(12);
  analogSetAttenuation(ADC_11db);
#endif
  for (uint8_t pin : pins) analogRead(pin); // initialize ADC before timing starts
  nextScan = micros();
}

void loop() {
  const uint32_t now = micros();
  const int32_t remaining = int32_t(nextScan - now);
  if (remaining > 0) {
#if defined(CONFIG_IDF_TARGET_ESP32S3)
    if (remaining > 1100) delay(1); // let the idle task run between scans
#endif
    return;
  }
  // Mark missed deadlines as gaps instead of sampling in a burst.
  const uint32_t skipped = (now - nextScan) / PERIOD_US;
  sequence += skipped;
  nextScan += (skipped + 1) * PERIOD_US;

  // Sync, little-endian scan number, eight little-endian ADC values, XOR.
  uint8_t frame[21] = {0xE7, BOARD_TAG, lowByte(sequence), highByte(sequence)};
  sequence++;
  for (uint8_t i = 0; i < 8; ++i) {
    const uint16_t value = analogRead(pins[i]);
    frame[4 + 2*i] = lowByte(value);
    frame[5 + 2*i] = highByte(value);
  }
  for (uint8_t i = 0; i < 20; ++i) frame[20] ^= frame[i];
  Serial.write(frame, sizeof(frame));
}
