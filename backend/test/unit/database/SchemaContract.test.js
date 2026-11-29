const fs = require('fs');
const path = require('path');

const schemaPath = path.join(__dirname, '../../../sql/20261127_add_password_reset_columns.sql');
const schema = fs.readFileSync(schemaPath, 'utf8');

describe('MySQL schema contract', () => {
  test('defines user required fields, uniqueness, roles and defaults', () => {
    // Arrange
    const users = schema.match(/CREATE TABLE users \((.*?)\n\);/s)[1];

    // Act / Assert
    expect(users).toMatch(/name VARCHAR\(255\) NOT NULL/);
    expect(users).toMatch(/email VARCHAR\(255\) NOT NULL UNIQUE/);
    expect(users).toMatch(/phoneNumber VARCHAR\(15\) UNIQUE/);
    expect(users).toMatch(/role ENUM\('user', 'pitch_owner', 'admin'\).*DEFAULT 'user'/s);
    expect(users).toMatch(/active TINYINT\(1\) DEFAULT 1/);
    expect(users).toMatch(/passwordResetToken CHAR\(64\)/);
    expect(users).toMatch(/passwordResetExpires DATETIME/);
  });

  test('defines pitch, slot and booking field constraints', () => {
    // Arrange
    const pitches = schema.match(/CREATE TABLE pitches \((.*?)\n\);/s)[1];
    const slots = schema.match(/CREATE TABLE timeSlots \((.*?)\n\);/s)[1];
    const bookings = schema.match(/CREATE TABLE bookings \((.*?)\n\);/s)[1];

    // Act / Assert
    expect(pitches).toMatch(/ownerId VARCHAR\(36\) NOT NULL/);
    expect(pitches).toMatch(/status ENUM\('active', 'maintenance', 'inactive'\)/);
    expect(pitches).toMatch(/pitchType ENUM\('5-a-side', '7-a-side', '11-a-side'\)/);
    expect(pitches).toMatch(/rating DECIMAL\(2,1\) NOT NULL DEFAULT 5\.0/);
    expect(pitches).toMatch(/pricePerHour DECIMAL\(12,2\) NOT NULL/);
    expect(slots).toMatch(/pitchId VARCHAR\(36\) NOT NULL/);
    expect(slots).toMatch(/startTime TIME NOT NULL/);
    expect(slots).toMatch(/endTime TIME NOT NULL/);
    expect(slots).toMatch(/price DECIMAL\(12,2\) NOT NULL/);
    expect(slots).toMatch(/isPeakHour TINYINT\(1\) NOT NULL DEFAULT 0/);
    expect(bookings).toMatch(/userId VARCHAR\(36\) NOT NULL/);
    expect(bookings).toMatch(/bookingDate DATE NOT NULL/);
    expect(bookings).toMatch(/status ENUM\(\s*'pending',\s*'confirmed',\s*'cancelled',\s*'refunded',\s*'completed'\s*\)/);
    expect(bookings).toMatch(/expiresAt DATETIME/);
    expect(bookings).toMatch(/paidAt DATETIME/);
  });

  test('preserves foreign-key cascades and booking slot uniqueness', () => {
    // Arrange / Act / Assert
    expect(schema).toMatch(/FOREIGN KEY \(ownerId\)[\s\S]*?REFERENCES users\(id\)[\s\S]*?ON DELETE CASCADE/);
    expect(schema).toMatch(/FOREIGN KEY \(pitchId\)[\s\S]*?REFERENCES pitches\(id\)[\s\S]*?ON DELETE CASCADE/);
    expect(schema).toMatch(/FOREIGN KEY \(userId\)[\s\S]*?REFERENCES users\(id\)[\s\S]*?ON DELETE CASCADE/);
    expect(schema).toMatch(/PRIMARY KEY \(bookingId, timeSlotId\)/);
    expect(schema).toMatch(/FOREIGN KEY \(bookingId\)[\s\S]*?REFERENCES bookings\(id\)[\s\S]*?ON DELETE CASCADE/);
    expect(schema).toMatch(/FOREIGN KEY \(timeSlotId\)[\s\S]*?REFERENCES timeSlots\(id\)[\s\S]*?ON DELETE CASCADE/);
  });

  test('makes additive migration columns repeatable', () => {
    // Arrange
    const additiveColumns = schema.match(/ALTER TABLE (?:users|pitches)[\s\S]*?;/g).join('\n');
    const addColumnClauses = additiveColumns.match(/ADD COLUMN(?: IF NOT EXISTS)?\s+\w+/g);

    // Act / Assert
    expect(addColumnClauses.length).toBeGreaterThan(0);
    expect(addColumnClauses.every((clause) => clause.includes('IF NOT EXISTS'))).toBe(true);
  });
});
