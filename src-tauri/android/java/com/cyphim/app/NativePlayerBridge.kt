package com.cyphim.app

import app.tauri.plugin.Channel
import java.util.concurrent.ConcurrentHashMap

object NativePlayerBridge {
  private val progressChannels = ConcurrentHashMap<String, Channel>()
  private val lastCheckpoints = ConcurrentHashMap<String, NativePlayerCheckpointPayload>()

  fun openSession(sessionId: String, progressChannel: Channel) {
    progressChannels[sessionId] = progressChannel
    lastCheckpoints.remove(sessionId)
  }

  fun closeSession(sessionId: String) {
    progressChannels.remove(sessionId)
    lastCheckpoints.remove(sessionId)
  }

  fun readLastCheckpoint(sessionId: String): NativePlayerCheckpointPayload? {
    return lastCheckpoints[sessionId]
  }

  fun sendCheckpoint(sessionId: String, payload: NativePlayerCheckpointPayload) {
    lastCheckpoints[sessionId] = payload
    progressChannels[sessionId]?.sendObject(payload)
  }
}
