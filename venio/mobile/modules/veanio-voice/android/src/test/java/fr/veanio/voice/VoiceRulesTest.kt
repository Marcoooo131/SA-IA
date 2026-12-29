package fr.veanio.voice

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class VoiceRulesTest {
  @Test fun `le silence n'est pas une panne`() {
    assertEquals("fin", VoiceRules.cause(6, true)); assertEquals("fin", VoiceRules.cause(7, true)); assertEquals("fin", VoiceRules.cause(5, true))
  }

  @Test fun `chaque panne a sa cause`() {
    assertEquals("network", VoiceRules.cause(2, false)); assertEquals("app-langue", VoiceRules.cause(12, false)); assertEquals("app-service", VoiceRules.cause(9, false))
    assertEquals("app-service", VoiceRules.cause(5, false)); assertEquals("audio-capture", VoiceRules.cause(3, true)); assertEquals("app-service", VoiceRules.cause(99, true))
  }

  @Test fun `un autre service n'est essayé qu'avant d'avoir écouté`() {
    assertTrue(VoiceRules.tryNext("app-service", false)); assertFalse(VoiceRules.tryNext("app-service", true)); assertFalse(VoiceRules.tryNext("network", false))
  }

  @Test fun `le volume reste entre 0 et 1`() {
    assertEquals(0.0, VoiceRules.level(-20f), 0.0); assertEquals(1.0, VoiceRules.level(40f), 0.0); assertEquals(0.5, VoiceRules.level(4f), 0.01)
  }
}
