package com.cyphim.app

import android.util.Log
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicReference

private data class NativePlayerSessionRecord(
  val sessionId: String,
  val movieSlug: String,
  val episodeName: String,
  val episodeSlug: String?,
  val createdAt: Long,
  val lastCheckpoint: NativePlayerCheckpointPayload? = null,
  val finalResult: NativePlayerActivityResultPayload? = null,
  val closedAt: Long? = null,
)

object NativePlayerSessionRegistry {
  private const val TAG = "CyPhimNativePlayer"
  private val sessions = ConcurrentHashMap<String, NativePlayerSessionRecord>()
  private val activeSessionId = AtomicReference<String?>(null)

  fun open(payload: NativePlayerLaunchPayload) {
    activeSessionId.set(payload.sessionId)
    sessions[payload.sessionId] = NativePlayerSessionRecord(
      sessionId = payload.sessionId,
      movieSlug = payload.movieSlug,
      episodeName = payload.episodeName,
      episodeSlug = payload.episodeSlug,
      createdAt = System.currentTimeMillis(),
    )
    Log.d(TAG, "session open id=${payload.sessionId} movie=${payload.movieSlug} episode=${payload.episodeSlug ?: payload.episodeName}")
  }

  fun activeSessionId(): String? {
    return activeSessionId.get()
  }

  fun checkpoint(sessionId: String, payload: NativePlayerCheckpointPayload) {
    sessions.compute(sessionId) { _, existing ->
      val record = existing ?: NativePlayerSessionRecord(
        sessionId = sessionId,
        movieSlug = "",
        episodeName = "",
        episodeSlug = null,
        createdAt = System.currentTimeMillis(),
      )
      record.copy(lastCheckpoint = payload)
    }
    Log.d(TAG, "checkpoint id=$sessionId reason=${payload.reason} position=${payload.position} duration=${payload.duration}")
  }

  fun finalize(sessionId: String, payload: NativePlayerActivityResultPayload) {
    sessions.compute(sessionId) { _, existing ->
      val record = existing ?: NativePlayerSessionRecord(
        sessionId = sessionId,
        movieSlug = "",
        episodeName = "",
        episodeSlug = null,
        createdAt = System.currentTimeMillis(),
      )
      record.copy(finalResult = payload, closedAt = System.currentTimeMillis())
    }
    Log.d(TAG, "finalize id=$sessionId status=${payload.status} position=${payload.position} duration=${payload.duration}")
  }

  fun fallbackResult(sessionId: String?): NativePlayerExternalResult? {
    if (sessionId == null) return null
    val record = sessions[sessionId] ?: return null
    val finalResult = record.finalResult
    if (finalResult != null) {
      Log.d(TAG, "fallback final result id=$sessionId status=${finalResult.status} position=${finalResult.position}")
      return finalResult.toExternalResult()
    }

    val checkpoint = record.lastCheckpoint ?: run {
      Log.w(TAG, "fallback missing checkpoint id=$sessionId")
      return null
    }
    Log.d(TAG, "fallback checkpoint id=$sessionId reason=${checkpoint.reason} position=${checkpoint.position}")
    return NativePlayerExternalResult(
      status = if (checkpoint.ended) "ended" else "close",
      position = checkpoint.position,
      duration = checkpoint.duration,
      ended = checkpoint.ended,
      requestedAction = null,
      error = null,
    )
  }

  fun close(sessionId: String) {
    sessions.remove(sessionId)
    activeSessionId.compareAndSet(sessionId, null)
    Log.d(TAG, "session close id=$sessionId")
  }
}

private fun NativePlayerActivityResultPayload.toExternalResult(): NativePlayerExternalResult {
  return NativePlayerExternalResult(
    status = status,
    position = position,
    duration = duration,
    ended = ended,
    requestedAction = requestedAction,
    error = error,
  )
}
