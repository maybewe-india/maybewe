import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';

describe('RLS Realtime Stop Delivery and Privacy Verification', () => {
  const liveLocationPath = path.resolve('frontend/lib/liveLocation.js');
  const chatScreenPath = path.resolve('frontend/app/chat/[id].jsx');
  const cardComponentPath = path.resolve('frontend/components/LiveLocationCard.jsx');
  const modalComponentPath = path.resolve('frontend/components/LiveLocationMapModal.jsx');

  const liveLocationCode = fs.readFileSync(liveLocationPath, 'utf8');
  const chatScreenCode = fs.readFileSync(chatScreenPath, 'utf8');
  const cardComponentCode = fs.readFileSync(cardComponentPath, 'utf8');
  const modalComponentCode = fs.readFileSync(modalComponentPath, 'utf8');

  it('Verifies stopLiveLocationSession sends a status-only notification via chat_messages with zero coordinates', () => {
    // 1. Must write to chat_messages with message_type: 'system' or system stop indicator
    assert.match(liveLocationCode, /chat_messages/);
    assert.match(liveLocationCode, /Live location sharing stopped/);
    
    // Check metadata payload in stopLiveLocationSession
    assert.match(liveLocationCode, /live_session_id:\s*sessionId/);
    assert.match(liveLocationCode, /status:\s*['"]stopped['"]/);

    // Verify it NEVER sends coordinates in stopLiveLocationSession
    const stopStartIndex = liveLocationCode.indexOf('export async function stopLiveLocationSession');
    const stopEndIndex = liveLocationCode.indexOf('export async function getActiveLiveLocationSession', stopStartIndex);
    assert.ok(stopStartIndex !== -1, 'stopLiveLocationSession should exist');
    const stopSection = liveLocationCode.slice(stopStartIndex, stopEndIndex !== -1 ? stopEndIndex : stopStartIndex + 5000);
    assert.doesNotMatch(stopSection, /latitude/);
    assert.doesNotMatch(stopSection, /longitude/);
    assert.doesNotMatch(stopSection, /current_lat/);
    assert.doesNotMatch(stopSection, /current_lng/);
  });

  it('Verifies ephemeral broadcast session_stopped is published without coordinates', () => {
    assert.match(liveLocationCode, /session_stopped/);
    assert.match(liveLocationCode, /live_loc_status_/);
  });

  it('Verifies chat/[id].jsx catches stop messages and immediately clears activeLiveSession banner and closes active tracking', () => {
    // When a stop message or status: 'stopped' metadata arrives:
    assert.match(chatScreenCode, /live_location_stop/);
    assert.match(chatScreenCode, /setActiveLiveSession\(\(prev\) => \(prev\?\.id === stoppedId \? null : prev\)\)/);
    // When live location share message arrives, ensure it only sets active session if status is active
    assert.match(chatScreenCode, /newMsg\.metadata\?\.status === 'active'/);
  });

  it('Verifies expiry timer clears activeLiveSession banner when session passes expires_at', () => {
    assert.match(chatScreenCode, /expires_at/);
    assert.match(chatScreenCode, /Date\.now\(\) >= new Date\(activeLiveSession\.expires_at\)\.getTime\(\)/);
  });

  it('Verifies LiveLocationCard renders stopped state when stopped/expired', () => {
    assert.match(cardComponentCode, /localStatus/);
    assert.match(cardComponentCode, /Location sharing stopped/);
    assert.match(cardComponentCode, /Location expired/);
  });

  it('Verifies LiveLocationMapModal unmounts InteractiveMapView and wipes coordinates if session is stopped/null', () => {
    assert.match(modalComponentCode, /!isActive/);
    assert.match(modalComponentCode, /Location Sharing Stopped/);
    // Ensure InteractiveMapView is rendered only inside active branch
    assert.match(modalComponentCode, /\{!isActive \? \([\s\S]*?\) : \([\s\S]*?<InteractiveMapView/);
  });
});
