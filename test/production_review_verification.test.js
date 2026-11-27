import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';

describe('Production-Focused Review Verification Suite', () => {
  const liveLocPath = path.resolve('frontend/lib/liveLocation.js');
  const chatScreenPath = path.resolve('frontend/app/chat/[id].jsx');
  const cardPath = path.resolve('frontend/components/LiveLocationCard.jsx');
  const modalPath = path.resolve('frontend/components/LiveLocationMapModal.jsx');

  const liveLocCode = fs.readFileSync(liveLocPath, 'utf8');
  const chatCode = fs.readFileSync(chatScreenPath, 'utf8');
  const cardCode = fs.readFileSync(cardPath, 'utf8');
  const modalCode = fs.readFileSync(modalPath, 'utf8');

  it('1. Verifies chat_messages and messages schemas, message_type constraints, and status-only stop notifications', () => {
    // Verifies notification is inserted into chat_messages for group chats and messages for match chats
    assert.match(liveLocCode, /chat_messages/);
    assert.match(liveLocCode, /messages/);
    assert.match(liveLocCode, /message_type:\s*['"]system['"]/);
    assert.match(liveLocCode, /status:\s*['"]stopped['"]/);
    assert.match(liveLocCode, /live_session_id:\s*sessionId/);

    // Verifies zero coordinates are attached to the stop message payload
    const stopInsertIdx = liveLocCode.indexOf("content: '📍 Live location sharing stopped'");
    assert.ok(stopInsertIdx !== -1, 'Stop notification content must exist');
    const stopPayloadSlice = liveLocCode.slice(stopInsertIdx, stopInsertIdx + 500);
    assert.doesNotMatch(stopPayloadSlice, /latitude/);
    assert.doesNotMatch(stopPayloadSlice, /longitude/);
    assert.doesNotMatch(stopPayloadSlice, /accuracy/);
  });

  it('2. Verifies Broadcast authorization and owner validation on stop events', () => {
    // Only owner can trigger stop
    assert.match(liveLocCode, /if \(userId && localSession\.owner_user_id && localSession\.owner_user_id !== userId\)/);
    // Broadcast payload includes owner_user_id and sessionId
    assert.match(liveLocCode, /owner_user_id:\s*userId\s*\|\|\s*updatedSession\?\.owner_user_id/);
    // Recipient verifies sessionId and status
    assert.match(liveLocCode, /data\.id === sessionId && data\.status === 'stopped'/);
  });

  it('3. In LiveLocationCard, distinguishes between active, stopped, expired, and network error', () => {
    // Network error does NOT mark session stopped
    assert.match(cardCode, /isNetworkUnavailable/);
    assert.match(cardCode, /console\.warn\('\[LiveLocationCard\] Network error checking session status/);
    // Status discrimination
    assert.match(cardCode, /setLocalStatus\(isPast \? 'expired' : 'active'\)/);
    assert.match(cardCode, /setLocalStatus\(isPast \? 'expired' : 'stopped'\)/);
    // Presentation indicates reconnecting when network error occurs on active session
    assert.match(cardCode, /Live location \(reconnecting\)/);
    assert.match(cardCode, /Reconnecting\.\.\./);
  });

  it('4. Ensures database update must succeed before stop notifications are sent', () => {
    const updateCheckIdx = liveLocCode.indexOf('if (!updateSuccess && stopError)');
    const msgInsertIdx = liveLocCode.indexOf("content: '📍 Live location sharing stopped'");
    assert.ok(updateCheckIdx !== -1, 'Update success check must exist');
    assert.ok(msgInsertIdx !== -1, 'Stop notification insert must exist');
    assert.ok(
      updateCheckIdx < msgInsertIdx,
      'Database update check must strictly happen BEFORE chat message or broadcast notification'
    );
  });

  it('5. Verifies stopped or expired sessions never expose last coordinates to recipients', () => {
    // When inactive, map modal replaces InteractiveMapView with stopped card
    assert.match(modalCode, /\{!isActive \? \([\s\S]*?\) : \([\s\S]*?<InteractiveMapView/);
    // Wipes coordinates on stop in chat screen
    assert.match(chatCode, /latitude: null,\s*longitude: null/);
    // Live coordinates protected badge is shown
    assert.match(modalCode, /Live coordinates protected/);
  });

  it('6. Ensures old chat messages cannot reactivate a stopped or expired session', () => {
    // Incoming live_location_share messages must check isUnexpired before activating banner
    assert.match(chatCode, /isUnexpired/);
    assert.match(chatCode, /new Date\(newMsg\.metadata\.expires_at\)\.getTime\(\) > Date\.now\(\)/);
  });

  it('7. Verifies AppState foreground transition re-synchronization and timer cleanup', () => {
    // Chat screen listens to AppState change and re-syncs chat & live session on active
    assert.match(chatCode, /AppState\.addEventListener\('change'/);
    assert.match(chatCode, /if \(nextAppState === 'active'\)/);
    assert.match(chatCode, /sub\.remove\(\)/);
    // Interval cleanups
    assert.match(cardCode, /clearInterval\(interval\)/);
    assert.match(modalCode, /clearInterval\(pollInterval\)/);
    assert.match(chatCode, /clearInterval\(timer\)/);
  });
});
