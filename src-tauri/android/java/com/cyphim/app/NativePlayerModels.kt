package com.cyphim.app

import app.tauri.annotation.InvokeArg
import app.tauri.plugin.Channel
import java.io.Serializable

@InvokeArg
class NativePlayerEpisodeTarget : Serializable {
  lateinit var episodeName: String
  var episodeSlug: String? = null
  lateinit var serverName: String
  var embedUrl: String? = null
  var m3u8Url: String? = null
  var mediaUrl: String? = null
  var mpegtsUrl: String? = null
}

@InvokeArg
class NativePlayerLaunchArgs {
  lateinit var sourceKind: String
  lateinit var sourceUrl: String
  lateinit var title: String
  var resumeAt: Double = 0.0
  lateinit var movieSlug: String
  lateinit var movieName: String
  var posterUrl: String? = null
  lateinit var episodeName: String
  var episodeSlug: String? = null
  var serverName: String = ""
  var episodes: ArrayList<NativePlayerEpisodeTarget> = arrayListOf()
  var currentEpisodeIndex: Int = -1
  var nextEpisode: NativePlayerEpisodeTarget? = null
  var prevEpisode: NativePlayerEpisodeTarget? = null
  lateinit var progressChannel: Channel

  fun toPayload(sessionId: String): NativePlayerLaunchPayload {
    return NativePlayerLaunchPayload(
      sessionId = sessionId,
      sourceKind = sourceKind,
      sourceUrl = sourceUrl,
      title = title,
      resumeAt = resumeAt,
      movieSlug = movieSlug,
      movieName = movieName,
      posterUrl = posterUrl,
      episodeName = episodeName,
      episodeSlug = episodeSlug,
      serverName = serverName,
      episodes = episodes,
      currentEpisodeIndex = currentEpisodeIndex,
      nextEpisode = nextEpisode,
      prevEpisode = prevEpisode,
    )
  }
}

@InvokeArg
class NativeExternalOpenArgs {
  lateinit var path: String
  var mimeType: String? = null
}

data class NativePlayerLaunchPayload(
  val sessionId: String,
  val sourceKind: String,
  val sourceUrl: String,
  val title: String,
  val resumeAt: Double,
  val movieSlug: String,
  val movieName: String,
  val posterUrl: String?,
  val episodeName: String,
  val episodeSlug: String?,
  val serverName: String,
  val episodes: ArrayList<NativePlayerEpisodeTarget>,
  val currentEpisodeIndex: Int,
  val nextEpisode: NativePlayerEpisodeTarget?,
  val prevEpisode: NativePlayerEpisodeTarget?,
) : Serializable

data class NativePlayerCheckpointPayload(
  val position: Double,
  val duration: Double,
  val ended: Boolean,
  val isPlaying: Boolean,
  val reason: String,
)

data class NativePlayerActivityResultPayload(
  val sessionId: String,
  val status: String,
  val position: Double,
  val duration: Double,
  val ended: Boolean,
  val requestedAction: String?,
  val error: String?,
) : Serializable

data class NativePlayerExternalResult(
  val status: String,
  val position: Double,
  val duration: Double,
  val ended: Boolean,
  val requestedAction: String?,
  val error: String?,
)
