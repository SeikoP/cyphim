package com.cyphim.app

import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.content.res.ColorStateList
import android.view.MotionEvent
import android.view.View
import android.widget.SeekBar
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.google.android.material.button.MaterialButton
import java.io.File
import kotlin.math.abs
import kotlin.math.roundToInt

class NativePlayerActivity : AppCompatActivity() {
  private lateinit var launchPayload: NativePlayerLaunchPayload
  private lateinit var playerView: PlayerView
  private lateinit var controlsTop: View
  private lateinit var controlsCenter: View
  private lateinit var controlsBottom: View
  private lateinit var optionsBackdrop: View
  private lateinit var optionsSheet: View
  private lateinit var lockDock: View
  private lateinit var gestureLayer: View
  private lateinit var hudLabel: TextView
  private lateinit var titleView: TextView
  private lateinit var metaView: TextView
  private lateinit var optionsMetaView: TextView
  private lateinit var closeButton: MaterialButton
  private lateinit var moreButton: MaterialButton
  private lateinit var prevButton: MaterialButton
  private lateinit var nextButton: MaterialButton
  private lateinit var playPauseButton: MaterialButton
  private lateinit var seekBackButton: MaterialButton
  private lateinit var seekForwardButton: MaterialButton
  private lateinit var lockButton: MaterialButton
  private lateinit var unlockButton: MaterialButton
  private lateinit var aspectRatioButton: MaterialButton
  private lateinit var rotateButton: MaterialButton
  private lateinit var timeCurrentView: TextView
  private lateinit var timeDurationView: TextView
  private lateinit var seekBar: SeekBar

  private lateinit var player: ExoPlayer
  private lateinit var audioManager: AudioManager

  private val uiHandler = Handler(Looper.getMainLooper())
  private val progressRunnable = object : Runnable {
    override fun run() {
      updatePlaybackUi()
      if (!isFinishing) {
        if (player.isPlaying) {
          maybeEmitProgressCheckpoint()
        }
        uiHandler.postDelayed(this, 500L)
      }
    }
  }
  private val hideControlsRunnable = Runnable {
    if (isLocked) {
      controlsVisible = false
      renderControlsVisibility()
    } else if (!optionsSheetOpen && player.isPlaying && !isScrubbing && !playbackEnded) {
      controlsVisible = false
      renderControlsVisibility()
    }
  }
  private val hideHudRunnable = Runnable {
    hudLabel.visibility = View.GONE
  }

  private var isLocked = false
  private var controlsVisible = true
  private var optionsSheetOpen = false
  private var isScrubbing = false
  private var playbackEnded = false
  private var finalized = false
  private var lastCheckpointAt = 0L
  private var brightnessLevel = 1f
  private var aspectRatioMode = AspectRatioMode.FIT
  private var gestureMode: GestureMode = GestureMode.NONE
  private var gestureStartX = 0f
  private var gestureStartY = 0f
  private var gestureStartSeekPosition = 0L
  private var gesturePreviewSeekPosition = 0L
  private var gestureStartVolume = 0
  private var gestureStartBrightness = 1f
  private var gestureMoved = false

  private enum class GestureMode {
    NONE,
    SEEK,
    VOLUME,
    BRIGHTNESS,
  }

  private enum class AspectRatioMode(
    val resizeMode: Int,
    val buttonLabel: String,
    val hudLabel: String,
  ) {
    FIT(
      resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT,
      buttonLabel = "Khung",
      hudLabel = "Tỷ lệ: vừa khung",
    ),
    FILL(
      resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FILL,
      buttonLabel = "Đầy",
      hudLabel = "Tỷ lệ: lấp đầy",
    ),
    ZOOM(
      resizeMode = AspectRatioFrameLayout.RESIZE_MODE_ZOOM,
      buttonLabel = "Zoom",
      hudLabel = "Tỷ lệ: phóng to",
    );

    fun next(): AspectRatioMode {
      return when (this) {
        FIT -> FILL
        FILL -> ZOOM
        ZOOM -> FIT
      }
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    WindowCompat.setDecorFitsSystemWindows(window, false)
    setContentView(R.layout.activity_native_player)

    val payload = readLaunchPayload(intent)
    if (payload == null) {
      finishWithResult(
        status = "error",
        requestedAction = null,
        error = "Thiếu payload cho Android native player.",
      )
      return
    }
    launchPayload = payload

    audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
    brightnessLevel = resolveInitialBrightness()

    bindViews()
    configureWindow()
    configureButtons()
    configureSeekBar()
    configureGestureLayer()
    configurePlayer()
    configureBackHandler()
    updatePlaybackUi()
    renderControlsVisibility()
    scheduleControlsAutoHide()
  }

  override fun onResume() {
    super.onResume()
    hideSystemBars()
    uiHandler.post(progressRunnable)
  }

  override fun onPause() {
    super.onPause()
    uiHandler.removeCallbacks(progressRunnable)
    emitCheckpoint("pause")
  }

  override fun onStop() {
    super.onStop()
    emitCheckpoint("pause")
  }

  override fun onDestroy() {
    uiHandler.removeCallbacksAndMessages(null)
    emitCheckpoint(if (playbackEnded) "ended" else "close")
    if (::player.isInitialized) {
      player.release()
    }
    super.onDestroy()
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) {
      hideSystemBars()
    }
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    hideSystemBars()
    updateRotateButtonLabel()
    updatePlaybackUi()
  }

  private fun bindViews() {
    playerView = findViewById(R.id.nativePlayerView)
    controlsTop = findViewById(R.id.nativePlayerControlsTop)
    controlsCenter = findViewById(R.id.nativePlayerControlsCenter)
    controlsBottom = findViewById(R.id.nativePlayerControlsBottom)
    optionsBackdrop = findViewById(R.id.nativePlayerOptionsBackdrop)
    optionsSheet = findViewById(R.id.nativePlayerOptionsSheet)
    lockDock = findViewById(R.id.nativePlayerLockDock)
    gestureLayer = findViewById(R.id.nativePlayerGestureLayer)
    hudLabel = findViewById(R.id.nativePlayerHud)
    titleView = findViewById(R.id.nativePlayerTitle)
    metaView = findViewById(R.id.nativePlayerMeta)
    optionsMetaView = findViewById(R.id.nativePlayerOptionsMeta)
    closeButton = findViewById(R.id.nativePlayerClose)
    moreButton = findViewById(R.id.nativePlayerMore)
    prevButton = findViewById(R.id.nativePlayerPrev)
    nextButton = findViewById(R.id.nativePlayerNext)
    playPauseButton = findViewById(R.id.nativePlayerPlayPause)
    seekBackButton = findViewById(R.id.nativePlayerSeekBack)
    seekForwardButton = findViewById(R.id.nativePlayerSeekForward)
    lockButton = findViewById(R.id.nativePlayerLock)
    unlockButton = findViewById(R.id.nativePlayerUnlock)
    aspectRatioButton = findViewById(R.id.nativePlayerAspectRatio)
    rotateButton = findViewById(R.id.nativePlayerRotate)
    timeCurrentView = findViewById(R.id.nativePlayerTimeCurrent)
    timeDurationView = findViewById(R.id.nativePlayerTimeDuration)
    seekBar = findViewById(R.id.nativePlayerSeekBar)

    titleView.text = launchPayload.title.ifBlank { launchPayload.episodeName }
    metaView.text = listOf(launchPayload.serverName, launchPayload.sourceKind.uppercase())
      .filter { it.isNotBlank() }
      .joinToString(" · ")
    optionsMetaView.text = listOf(launchPayload.serverName, launchPayload.sourceKind.uppercase())
      .filter { it.isNotBlank() }
      .joinToString(" · ")
  }

  private fun configureWindow() {
    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    applyAspectRatioMode()
    updateRotateButtonLabel()
  }

  private fun configureButtons() {
    closeButton.setOnClickListener {
      finishWithResult(
        status = if (playbackEnded) "ended" else "close",
        requestedAction = null,
        error = null,
      )
    }

    moreButton.setOnClickListener {
      openOptionsSheet()
    }

    val hasEpisodeNavigation = launchPayload.prevEpisode != null || launchPayload.nextEpisode != null
    moreButton.visibility = if (hasEpisodeNavigation) View.VISIBLE else View.GONE
    prevButton.visibility = if (launchPayload.prevEpisode != null) View.VISIBLE else View.GONE
    nextButton.visibility = if (launchPayload.nextEpisode != null) View.VISIBLE else View.GONE

    prevButton.setOnClickListener {
      finishWithResult(
        status = "close",
        requestedAction = "prev",
        error = null,
      )
    }

    nextButton.setOnClickListener {
      finishWithResult(
        status = "close",
        requestedAction = "next",
        error = null,
      )
    }

    optionsBackdrop.setOnClickListener {
      closeOptionsSheet()
    }

    playPauseButton.setOnClickListener {
      if (player.isPlaying) {
        player.pause()
      } else {
        playbackEnded = false
        player.play()
      }
      showControls()
      updatePlaybackUi()
    }

    seekBackButton.setOnClickListener {
      seekBy(-10_000L)
    }

    seekForwardButton.setOnClickListener {
      seekBy(10_000L)
    }

    lockButton.setOnClickListener {
      optionsSheetOpen = false
      isLocked = true
      controlsVisible = false
      hudLabel.visibility = View.GONE
      renderControlsVisibility()
    }

    unlockButton.setOnClickListener {
      isLocked = false
      controlsVisible = true
      renderControlsVisibility()
      scheduleControlsAutoHide()
    }

    aspectRatioButton.setOnClickListener {
      closeOptionsSheet()
      aspectRatioMode = aspectRatioMode.next()
      applyAspectRatioMode()
      showHud(aspectRatioMode.hudLabel)
      showControls()
    }

    rotateButton.setOnClickListener {
      closeOptionsSheet()
      toggleOrientation()
      showControls()
    }
  }

  private fun configureSeekBar() {
    seekBar.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
      override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
        if (!fromUser) return
        timeCurrentView.text = formatDuration(progress.toLong())
      }

      override fun onStartTrackingTouch(seekBar: SeekBar?) {
        isScrubbing = true
        showControls()
      }

      override fun onStopTrackingTouch(seekBar: SeekBar?) {
        val progressSeconds = seekBar?.progress ?: 0
        player.seekTo(progressSeconds * 1000L)
        playbackEnded = false
        isScrubbing = false
        updatePlaybackUi()
        emitCheckpoint("progress")
        scheduleControlsAutoHide()
      }
    })
  }

  private fun configureGestureLayer() {
    gestureLayer.setOnTouchListener { _, event ->
      when (event.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          gestureMode = GestureMode.NONE
          gestureMoved = false
          gestureStartX = event.x
          gestureStartY = event.y
          gestureStartSeekPosition = player.currentPosition.coerceAtLeast(0L)
          gesturePreviewSeekPosition = gestureStartSeekPosition
          gestureStartVolume = currentVolumePercent()
          gestureStartBrightness = brightnessLevel
          true
        }

        MotionEvent.ACTION_MOVE -> {
          if (isLocked) {
            return@setOnTouchListener true
          }

          val dx = event.x - gestureStartX
          val dy = event.y - gestureStartY
          val absDx = abs(dx)
          val absDy = abs(dy)
          if (gestureMode == GestureMode.NONE) {
            if (absDx > absDy && absDx > 18f) {
              gestureMode = GestureMode.SEEK
            } else if (absDy > absDx && absDy > 18f) {
              gestureMode = if (gestureStartX >= gestureLayer.width / 2f) GestureMode.VOLUME else GestureMode.BRIGHTNESS
            }
          }

          when (gestureMode) {
            GestureMode.SEEK -> {
              gestureMoved = true
              controlsVisible = false
              renderControlsVisibility()
              val duration = if (player.duration != C.TIME_UNSET && player.duration > 0L) player.duration else Long.MAX_VALUE
              val seekRangeMs = 120_000L
              val deltaMs = ((dx / gestureLayer.width.coerceAtLeast(1)) * seekRangeMs.toFloat()).roundToInt().toLong()
              gesturePreviewSeekPosition = (gestureStartSeekPosition + deltaMs).coerceIn(0L, duration)
              showHud("Tua ${formatDuration(gesturePreviewSeekPosition / 1000L)}")
            }

            GestureMode.VOLUME -> {
              gestureMoved = true
              controlsVisible = false
              renderControlsVisibility()
              val nextVolume = (gestureStartVolume + ((-dy / gestureLayer.height) * 120f).roundToInt())
                .coerceIn(0, 100)
              setVolumePercent(nextVolume)
              showHud("Âm lượng ${nextVolume}%")
            }

            GestureMode.BRIGHTNESS -> {
              gestureMoved = true
              controlsVisible = false
              renderControlsVisibility()
              val nextBrightness = (gestureStartBrightness + ((-dy / gestureLayer.height) * 1.2f))
                .coerceIn(0.25f, 1f)
              setBrightness(nextBrightness)
              showHud("Độ sáng ${(nextBrightness * 100f).roundToInt()}%")
            }

            GestureMode.NONE -> Unit
          }
          true
        }

        MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
          if (!gestureMoved) {
            if (isLocked) {
              controlsVisible = !controlsVisible
              renderControlsVisibility()
              if (controlsVisible) {
                scheduleControlsAutoHide()
              }
            } else {
              if (optionsSheetOpen) {
                closeOptionsSheet()
                gestureMode = GestureMode.NONE
                gestureMoved = false
                return@setOnTouchListener true
              }
              controlsVisible = !controlsVisible
              renderControlsVisibility()
              if (controlsVisible) {
                scheduleControlsAutoHide()
              }
            }
          } else {
            if (gestureMode == GestureMode.SEEK) {
              player.seekTo(gesturePreviewSeekPosition)
              playbackEnded = false
              updatePlaybackUi()
              uiHandler.removeCallbacks(hideHudRunnable)
              uiHandler.postDelayed(hideHudRunnable, 250L)
            }
            emitCheckpoint("progress")
            optionsSheetOpen = false
            controlsVisible = false
            renderControlsVisibility()
          }
          gestureMode = GestureMode.NONE
          gestureMoved = false
          true
        }

        else -> false
      }
    }
  }

  private fun configurePlayer() {
    val loadControl = DefaultLoadControl.Builder()
      .setBufferDurationsMs(
        30_000,
        90_000,
        1_200,
        2_500,
      )
      .build()

    player = ExoPlayer.Builder(this)
      .setLoadControl(loadControl)
      .build()
      .apply {
        addListener(object : Player.Listener {
          override fun onIsPlayingChanged(isPlaying: Boolean) {
            updatePlaybackUi()
            if (isPlaying) {
              scheduleControlsAutoHide()
            } else {
              controlsVisible = true
              renderControlsVisibility()
            }
          }

          override fun onPlaybackStateChanged(playbackState: Int) {
            updatePlaybackUi()
            if (playbackState == Player.STATE_ENDED) {
              playbackEnded = true
              controlsVisible = true
              renderControlsVisibility()
              emitCheckpoint("ended")
            }
          }

          override fun onPlayerError(error: PlaybackException) {
            finishWithResult(
              status = "error",
              requestedAction = null,
              error = error.message ?: "Media3 không phát được nguồn video này.",
            )
          }
        })
      }

    playerView.player = player
    playerView.useController = false
    playerView.keepScreenOn = true
    playerView.resizeMode = aspectRatioMode.resizeMode

    val sourceUri = if (launchPayload.sourceUrl.startsWith("/")) {
      Uri.fromFile(File(launchPayload.sourceUrl))
    } else {
      Uri.parse(launchPayload.sourceUrl)
    }
    val mediaItemBuilder = MediaItem.Builder().setUri(sourceUri)
    if (launchPayload.sourceKind == "hls") {
      mediaItemBuilder.setMimeType(MimeTypes.APPLICATION_M3U8)
    }

    player.setMediaItem(mediaItemBuilder.build())
    if (launchPayload.resumeAt > 0) {
      player.seekTo((launchPayload.resumeAt * 1000.0).roundToLongSafe())
    }
    player.prepare()
    player.playWhenReady = true
  }

  private fun seekBy(deltaMs: Long) {
    val duration = if (player.duration != C.TIME_UNSET && player.duration > 0L) player.duration else Long.MAX_VALUE
    val targetPosition = (player.currentPosition + deltaMs).coerceIn(0L, duration)
    player.seekTo(targetPosition)
    playbackEnded = false
    showControls()
    updatePlaybackUi()
    emitCheckpoint("progress")
  }

  private fun configureBackHandler() {
    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        if (optionsSheetOpen) {
          closeOptionsSheet()
          return
        }
        finishWithResult(
          status = if (playbackEnded) "ended" else "close",
          requestedAction = null,
          error = null,
        )
      }
    })
  }

  private fun updatePlaybackUi() {
    if (!::player.isInitialized) return

    val durationSeconds = if (player.duration != C.TIME_UNSET && player.duration > 0L) {
      (player.duration / 1000L).toInt()
    } else {
      0
    }
    val positionSeconds = (player.currentPosition.coerceAtLeast(0L) / 1000L).toInt()

    if (!isScrubbing) {
      seekBar.max = durationSeconds.coerceAtLeast(0)
      seekBar.progress = positionSeconds.coerceIn(0, durationSeconds.coerceAtLeast(0))
    }

    timeCurrentView.text = formatDuration(positionSeconds.toLong())
    timeDurationView.text = formatDuration(durationSeconds.toLong())
    val playPauseIcon = if (player.isPlaying) R.drawable.cp_player_ic_pause else R.drawable.cp_player_ic_play
    playPauseButton.iconTint = ColorStateList.valueOf(getColor(android.R.color.white))
    playPauseButton.setIconResource(playPauseIcon)
    playPauseButton.contentDescription = if (player.isPlaying) "Tạm dừng" else if (playbackEnded) "Phát lại" else "Phát"
    aspectRatioButton.text = ""
    aspectRatioButton.contentDescription = aspectRatioMode.hudLabel
  }

  private fun renderControlsVisibility() {
    val controlsAreVisible = controlsVisible && !isLocked
    controlsTop.visibility = if (controlsAreVisible) View.VISIBLE else View.GONE
    controlsCenter.visibility = if (controlsAreVisible) View.VISIBLE else View.GONE
    controlsBottom.visibility = if (controlsAreVisible) View.VISIBLE else View.GONE
    optionsBackdrop.visibility = if (controlsAreVisible && optionsSheetOpen) View.VISIBLE else View.GONE
    optionsSheet.visibility = if (controlsAreVisible && optionsSheetOpen) View.VISIBLE else View.GONE
    lockDock.visibility = if (isLocked && controlsVisible) View.VISIBLE else View.GONE
  }

  private fun showControls() {
    controlsVisible = true
    renderControlsVisibility()
    scheduleControlsAutoHide()
  }

  private fun scheduleControlsAutoHide() {
    uiHandler.removeCallbacks(hideControlsRunnable)
    if (isLocked && controlsVisible) {
      uiHandler.postDelayed(hideControlsRunnable, 1600L)
    } else if (!isLocked && !optionsSheetOpen && player.isPlaying && !isScrubbing && !playbackEnded) {
      uiHandler.postDelayed(hideControlsRunnable, 2500L)
    }
  }

  private fun openOptionsSheet() {
    if (isLocked) return
    if (launchPayload.prevEpisode == null && launchPayload.nextEpisode == null) return
    controlsVisible = true
    optionsSheetOpen = true
    renderControlsVisibility()
    uiHandler.removeCallbacks(hideControlsRunnable)
  }

  private fun closeOptionsSheet() {
    if (!optionsSheetOpen) return
    optionsSheetOpen = false
    renderControlsVisibility()
    scheduleControlsAutoHide()
  }

  private fun showHud(label: String) {
    hudLabel.text = label
    hudLabel.visibility = View.VISIBLE
    uiHandler.removeCallbacks(hideHudRunnable)
    uiHandler.postDelayed(hideHudRunnable, 800L)
  }

  private fun maybeEmitProgressCheckpoint() {
    val now = System.currentTimeMillis()
    if (now - lastCheckpointAt < 2500L) return
    emitCheckpoint("progress")
  }

  private fun emitCheckpoint(reason: String) {
    if (!::player.isInitialized || finalized) return
    lastCheckpointAt = System.currentTimeMillis()
    NativePlayerBridge.sendCheckpoint(
      launchPayload.sessionId,
      NativePlayerCheckpointPayload(
        position = player.currentPosition.coerceAtLeast(0L).toDouble() / 1000.0,
        duration = if (player.duration != C.TIME_UNSET && player.duration > 0L) player.duration.toDouble() / 1000.0 else 0.0,
        ended = playbackEnded,
        isPlaying = player.isPlaying,
        reason = reason,
      ),
    )
  }

  private fun finishWithResult(status: String, requestedAction: String?, error: String?) {
    if (finalized) {
      finish()
      return
    }
    emitCheckpoint(if (status == "error") "error" else if (playbackEnded) "ended" else "close")
    finalized = true
    val payload = NativePlayerActivityResultPayload(
      sessionId = if (::launchPayload.isInitialized) launchPayload.sessionId else "",
      status = status,
      position = if (::player.isInitialized) player.currentPosition.coerceAtLeast(0L).toDouble() / 1000.0 else 0.0,
      duration = if (::player.isInitialized && player.duration != C.TIME_UNSET && player.duration > 0L) player.duration.toDouble() / 1000.0 else 0.0,
      ended = playbackEnded || status == "ended",
      requestedAction = requestedAction,
      error = error,
    )
    setResult(
      RESULT_OK,
      Intent().putExtra(EXTRA_RESULT_PAYLOAD, payload),
    )
    finish()
  }

  private fun setVolumePercent(percent: Int) {
    val safePercent = percent.coerceIn(0, 100)
    val maxVolume = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
    val targetVolume = ((safePercent / 100f) * maxVolume).roundToInt().coerceIn(0, maxVolume)
    audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, targetVolume, 0)
  }

  private fun currentVolumePercent(): Int {
    val maxVolume = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
    val currentVolume = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
    return ((currentVolume.toFloat() / maxVolume.toFloat()) * 100f).roundToInt().coerceIn(0, 100)
  }

  private fun resolveInitialBrightness(): Float {
    val windowBrightness = window.attributes.screenBrightness
    return if (windowBrightness > 0f) windowBrightness else 1f
  }

  private fun setBrightness(level: Float) {
    brightnessLevel = level
    val params = window.attributes
    params.screenBrightness = level
    window.attributes = params
  }

  private fun toggleOrientation() {
    val isLandscapeNow = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
    requestedOrientation = if (isLandscapeNow) {
      ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
    } else {
      ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
    }
    updateRotateButtonLabel()
  }

  private fun applyAspectRatioMode() {
    if (::playerView.isInitialized) {
      playerView.resizeMode = aspectRatioMode.resizeMode
    }
    if (::aspectRatioButton.isInitialized) {
      aspectRatioButton.text = ""
      aspectRatioButton.contentDescription = aspectRatioMode.hudLabel
    }
  }

  private fun updateRotateButtonLabel() {
    val isLandscapeNow = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
    rotateButton.text = ""
    rotateButton.contentDescription = if (isLandscapeNow) "Xoay dọc" else "Xoay ngang"
  }

  private fun hideSystemBars() {
    val controller = WindowInsetsControllerCompat(window, window.decorView)
    controller.hide(WindowInsetsCompat.Type.systemBars())
    controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
  }

  companion object {
    private const val EXTRA_LAUNCH_PAYLOAD = "com.cyphim.app.EXTRA_NATIVE_PLAYER_PAYLOAD"
    private const val EXTRA_RESULT_PAYLOAD = "com.cyphim.app.EXTRA_NATIVE_PLAYER_RESULT"

    fun createIntent(context: Context, payload: NativePlayerLaunchPayload): Intent {
      return Intent(context, NativePlayerActivity::class.java).apply {
        putExtra(EXTRA_LAUNCH_PAYLOAD, payload)
      }
    }

    fun readResultPayload(intent: Intent?): NativePlayerActivityResultPayload? {
      return intent?.serializableExtraCompat(EXTRA_RESULT_PAYLOAD)
    }

    private fun readLaunchPayload(intent: Intent): NativePlayerLaunchPayload? {
      return intent.serializableExtraCompat(EXTRA_LAUNCH_PAYLOAD)
    }
  }
}

private fun formatDuration(seconds: Long): String {
  val safeSeconds = seconds.coerceAtLeast(0L)
  val hours = safeSeconds / 3600L
  val minutes = (safeSeconds % 3600L) / 60L
  val remainingSeconds = safeSeconds % 60L
  return if (hours > 0L) {
    String.format("%d:%02d:%02d", hours, minutes, remainingSeconds)
  } else {
    String.format("%d:%02d", minutes, remainingSeconds)
  }
}

private fun Double.roundToLongSafe(): Long {
  if (this.isNaN() || this.isInfinite()) return 0L
  return (this.coerceAtLeast(0.0)).roundToInt().toLong()
}

private inline fun <reified T : java.io.Serializable> Intent.serializableExtraCompat(key: String): T? {
  return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
    getSerializableExtra(key, T::class.java)
  } else {
    @Suppress("DEPRECATION")
    getSerializableExtra(key) as? T
  }
}
