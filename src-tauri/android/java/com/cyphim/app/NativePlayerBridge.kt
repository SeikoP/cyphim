package com.cyphim.app

import app.tauri.plugin.Channel
import java.util.concurrent.ConcurrentHashMap

object NativePlayerBridge {
  private val progressChannels = ConcurrentHashMap<String, Channel>()

  fun openSession(sessionId: String, progressChannel: Channel) {
    progressChannels[sessionId] = progressChannel
  }

  fun closeSession(sessionId: String) {
    progressChannels.remove(sessionId)
  }

  fun sendCheckpoint(sessionId: String, payload: NativePlayerCheckpointPayload) {
    progressChannels[sessionId]?.sendObject(payload)
  }
}
