package com.togethertrack.mobile.sync

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.io.File
import java.nio.charset.StandardCharsets
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Android Keystore-backed AES-GCM vault for storing tokens and temporary pending telemetry
 * in private app storage without requiring an interactive user unlock prompt during WorkManager runs.
 */
object SecureSyncVault {

  private const val ANDROID_KEYSTORE = "AndroidKeyStore"
  private const val KEY_ALIAS = "TogetherTrackSyncVaultKey"
  private const val TRANSFORMATION = "AES/GCM/NoPadding"
  private const val GCM_IV_LENGTH_BYTES = 12
  private const val GCM_TAG_LENGTH_BITS = 128

  private val ioLock = Any()

  private fun getOrCreateKey(): SecretKey {
    val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
    val existing = keyStore.getKey(KEY_ALIAS, null) as? SecretKey
    if (existing != null) {
      return existing
    }

    val keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
    val spec =
      KeyGenParameterSpec.Builder(
          KEY_ALIAS,
          KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .setUserAuthenticationRequired(false)
        .build()

    keyGenerator.init(spec)
    return keyGenerator.generateKey()
  }

  fun writeEncryptedUtf8(context: Context, fileName: String, plaintext: String) {
    synchronized(ioLock) {
      val key = getOrCreateKey()
      val cipher = Cipher.getInstance(TRANSFORMATION)
      cipher.init(Cipher.ENCRYPT_MODE, key)
      val iv = cipher.iv
      val ciphertext = cipher.doFinal(plaintext.toByteArray(StandardCharsets.UTF_8))

      val payload = ByteArray(iv.size + ciphertext.size)
      System.arraycopy(iv, 0, payload, 0, iv.size)
      System.arraycopy(ciphertext, 0, payload, iv.size, ciphertext.size)

      val targetFile = File(context.applicationContext.filesDir, fileName)
      val tempFile = File(context.applicationContext.filesDir, "$fileName.tmp")
      tempFile.writeBytes(payload)
      if (!tempFile.renameTo(targetFile)) {
        targetFile.writeBytes(payload)
        tempFile.delete()
      }
    }
  }

  fun readDecryptedUtf8(context: Context, fileName: String): String? {
    synchronized(ioLock) {
      val targetFile = File(context.applicationContext.filesDir, fileName)
      if (!targetFile.exists()) {
        return null
      }

      return try {
        val raw = targetFile.readBytes()
        if (raw.size <= GCM_IV_LENGTH_BYTES) {
          targetFile.delete()
          return null
        }

        val iv = raw.copyOfRange(0, GCM_IV_LENGTH_BYTES)
        val ciphertext = raw.copyOfRange(GCM_IV_LENGTH_BYTES, raw.size)
        val key = getOrCreateKey()
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv))
        val plaintext = cipher.doFinal(ciphertext)
        String(plaintext, StandardCharsets.UTF_8)
      } catch (_: GeneralSecurityException) {
        targetFile.delete()
        null
      } catch (_: RuntimeException) {
        null
      }
    }
  }

  fun deleteFile(context: Context, fileName: String) {
    synchronized(ioLock) {
      val targetFile = File(context.applicationContext.filesDir, fileName)
      if (targetFile.exists()) {
        targetFile.delete()
      }
    }
  }
}
