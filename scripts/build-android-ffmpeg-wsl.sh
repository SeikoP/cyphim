#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "usage: $0 <abi> [ffmpeg-version]" >&2
  echo "abis: x86_64 | arm64-v8a | armeabi-v7a" >&2
  exit 1
fi

ABI="$1"
FFMPEG_VERSION="${2:-7.1.3}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

ANDROID_HOME_DEFAULT="/mnt/c/Users/Admin/AppData/Local/Android/Sdk"
ANDROID_HOME="${ANDROID_HOME:-$ANDROID_HOME_DEFAULT}"
LOCAL_NDK_HOME_DEFAULT="/mnt/e/Project/cyphim/.tmp/android-ndk/android-ndk-r29"
if [[ -d "${LOCAL_NDK_HOME_DEFAULT}" ]]; then
  NDK_HOME_DEFAULT="${LOCAL_NDK_HOME_DEFAULT}"
else
  NDK_HOME_DEFAULT="${ANDROID_HOME}/ndk/29.0.13846066"
fi
NDK_HOME="${NDK_HOME:-$NDK_HOME_DEFAULT}"

if [[ -d "${NDK_HOME}/toolchains/llvm/prebuilt/linux-x86_64" ]]; then
  TOOLCHAIN="${NDK_HOME}/toolchains/llvm/prebuilt/linux-x86_64"
elif [[ -d "${NDK_HOME}/toolchains/llvm/prebuilt/windows-x86_64" ]]; then
  TOOLCHAIN="${NDK_HOME}/toolchains/llvm/prebuilt/windows-x86_64"
else
  TOOLCHAIN="${NDK_HOME}/toolchains/llvm/prebuilt/linux-x86_64"
fi

if [[ ! -d "${TOOLCHAIN}" ]]; then
  echo "missing android toolchain at ${TOOLCHAIN}" >&2
  exit 1
fi

resolve_tool() {
  local candidate="$1"
  if [[ -x "${candidate}" ]]; then
    printf '%s\n' "${candidate}"
    return 0
  fi
  if [[ -x "${candidate}.exe" ]]; then
    printf '%s\n' "${candidate}.exe"
    return 0
  fi
  return 1
}

case "${ABI}" in
  x86_64)
    TARGET_ARCH="x86_64"
    TARGET_TRIPLE="x86_64-linux-android"
    API=24
    CPU="x86-64"
    ;;
  arm64-v8a)
    TARGET_ARCH="aarch64"
    TARGET_TRIPLE="aarch64-linux-android"
    API=24
    CPU="armv8-a"
    ;;
  armeabi-v7a)
    TARGET_ARCH="arm"
    TARGET_TRIPLE="armv7a-linux-androideabi"
    API=24
    CPU="armv7-a"
    ;;
  *)
    echo "unsupported abi: ${ABI}" >&2
    exit 1
    ;;
esac

CC="$(resolve_tool "${TOOLCHAIN}/bin/${TARGET_TRIPLE}${API}-clang")"
CXX="$(resolve_tool "${TOOLCHAIN}/bin/${TARGET_TRIPLE}${API}-clang++")"
AR="$(resolve_tool "${TOOLCHAIN}/bin/llvm-ar")"
RANLIB="$(resolve_tool "${TOOLCHAIN}/bin/llvm-ranlib")"
STRIP="$(resolve_tool "${TOOLCHAIN}/bin/llvm-strip")"
NM="$(resolve_tool "${TOOLCHAIN}/bin/llvm-nm")"
READELF="$(resolve_tool "${TOOLCHAIN}/bin/llvm-readelf")"

BUILD_ROOT="${REPO_ROOT}/.tmp/android-ffmpeg-build"
SRC_ROOT="${BUILD_ROOT}/src"
WORK_ROOT="${BUILD_ROOT}/work/${ABI}"
INSTALL_ROOT="${BUILD_ROOT}/install/${ABI}"
OUTPUT_PATH="${REPO_ROOT}/src-tauri/android-jniLibs/${ABI}/libffmpeg_exec.so"

mkdir -p "${SRC_ROOT}" "${WORK_ROOT}" "${INSTALL_ROOT}" "$(dirname "${OUTPUT_PATH}")"

ARCHIVE_NAME="ffmpeg-${FFMPEG_VERSION}.tar.xz"
ARCHIVE_PATH="${SRC_ROOT}/${ARCHIVE_NAME}"
SOURCE_DIR="${SRC_ROOT}/ffmpeg-${FFMPEG_VERSION}"

if [[ ! -f "${ARCHIVE_PATH}" ]]; then
  curl -L "https://ffmpeg.org/releases/${ARCHIVE_NAME}" -o "${ARCHIVE_PATH}"
fi

if [[ ! -d "${SOURCE_DIR}" ]]; then
  tar -xf "${ARCHIVE_PATH}" -C "${SRC_ROOT}"
fi

rm -rf "${WORK_ROOT}" "${INSTALL_ROOT}"
mkdir -p "${WORK_ROOT}" "${INSTALL_ROOT}"

pushd "${WORK_ROOT}" >/dev/null

"${SOURCE_DIR}/configure" \
  --prefix="${INSTALL_ROOT}" \
  --target-os=android \
  --arch="${TARGET_ARCH}" \
  --cpu="${CPU}" \
  --enable-cross-compile \
  --cc="${CC}" \
  --cxx="${CXX}" \
  --ar="${AR}" \
  --ranlib="${RANLIB}" \
  --nm="${NM}" \
  --strip="${STRIP}" \
  --disable-asm \
  --disable-debug \
  --disable-doc \
  --disable-ffplay \
  --disable-ffprobe \
  --disable-avdevice \
  --disable-postproc \
  --disable-autodetect \
  --disable-shared \
  --enable-static \
  --enable-pic \
  --disable-network \
  --enable-protocol=file \
  --enable-protocol=pipe \
  --enable-demuxer=hls \
  --enable-demuxer=mpegts \
  --enable-muxer=mp4 \
  --enable-muxer=matroska \
  --enable-parser=aac \
  --enable-parser=h264 \
  --enable-parser=hevc \
  --enable-bsf=aac_adtstoasc \
  --extra-cflags="-fPIC" \
  --extra-ldflags="-Wl,-z,max-page-size=16384 -pie"

make -j"$(nproc)"
cp -f ffmpeg "${OUTPUT_PATH}"
"${STRIP}" "${OUTPUT_PATH}"

echo "built ${OUTPUT_PATH}"
"${READELF}" -l "${OUTPUT_PATH}" | grep "LOAD" || true

popd >/dev/null
