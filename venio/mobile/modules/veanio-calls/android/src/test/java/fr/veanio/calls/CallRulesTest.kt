package fr.veanio.calls

import fr.veanio.calls.CallRules.Kind
import fr.veanio.calls.CallRules.SmsOutcome
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CallRulesTest {
  @Test fun onlyARealMissedCallIsMissed() {
    assertEquals(Kind.MISSED, CallRules.kind(3, 0))
    assertEquals(Kind.REJECTED, CallRules.kind(5, 0))
    assertEquals(Kind.ANSWERED, CallRules.kind(1, 42))
    assertEquals(Kind.ANSWERED, CallRules.kind(1, 0))     // appel interrompu : pas de SMS par prudence
    assertEquals(Kind.ANSWERED, CallRules.kind(7, 0))     // décroché sur une montre ou une tablette
    assertEquals(Kind.OUTGOING, CallRules.kind(2, 10))
    for (other in listOf(4, 6, 0, 99, -1)) assertEquals(Kind.OTHER, CallRules.kind(other, 0))
  }

  @Test fun hiddenNumbersAreNeverUsed() {
    assertEquals("0612345678", CallRules.number(" 0612345678 ", 1))
    for (presentation in 2..5) assertNull(CallRules.number("0612345678", presentation))
    for (raw in listOf(null, "", "  ", "-1", "-2")) assertNull(CallRules.number(raw, 1))
    assertEquals("Numéro masqué", CallRules.mask(null))
  }

  @Test fun sameCallSameKey() {
    assertEquals(CallRules.key(1000, "0612345678"), CallRules.key(1000, "0612345678"))
    assertNotEquals(CallRules.key(1000, "0612345678"), CallRules.key(1001, "0612345678"))
    assertNotEquals(CallRules.key(1000, "0612345678"), CallRules.key(1000, null))
    assertEquals(32, CallRules.key(1000, null).length)
  }

  @Test fun numbersAreComparedAcrossFormats() {
    assertTrue(CallRules.samePerson("06 12 34 56 78", "+33612345678"))
    assertTrue(CallRules.samePerson("0033612345678", "0612345678"))
    assertFalse(CallRules.samePerson("0612345678", "0612345679"))
    assertFalse(CallRules.samePerson("3639", "0612343639"))
    assertFalse(CallRules.samePerson(null, null))
    assertEquals("06 •• •• 56 78", CallRules.mask("+33612345678"))
    assertEquals("06 •• •• 56 78", CallRules.mask("0033612345678"))
    assertEquals("06 12 34 56 78", CallRules.local("+33612345678"))
    assertEquals("+32470123456", CallRules.local("+32470123456"))
    assertEquals("912 345 678", CallRules.local("+351912345678"))
    assertEquals("912 345 678", CallRules.local("912345678"))
    assertEquals("912 ••• 678", CallRules.mask("00351912345678"))
    assertTrue(CallRules.samePerson("+351912345678", "912345678"))
    assertEquals("Chamada perdida: resposta pronta", Words.say("pt", "Appel manqué : réponse prête"))
    assertEquals("Toque para enviar o SMS para 912 345 678.", Words.say("pt", "Touchez pour envoyer le SMS au {0}.", "912 345 678"))
    assertEquals("Touchez pour envoyer le SMS au 06 12 34 56 78.", Words.say(null, "Touchez pour envoyer le SMS au {0}.", "06 12 34 56 78"))
  }

  @Test fun ringIsKnownOnlyForThatCall() {
    assertEquals(12.0, CallRules.ringSeconds(100_000, 101_000, 113_000)!!, 0.01)
    assertNull(CallRules.ringSeconds(100_000, 200_000, 210_000))
    assertNull(CallRules.ringSeconds(100_000, 0, 0))
  }

  @Test fun aLongMessageIsSentOnlyWhenEveryPartIs() {
    assertEquals(SmsOutcome.WAITING, CallRules.smsOutcome(3, 2, 0, 0, 1))
    assertEquals(SmsOutcome.SENT, CallRules.smsOutcome(3, 3, 0, 0, 1))
    assertEquals(SmsOutcome.RETRY, CallRules.smsOutcome(3, 0, 3, 4, 1))
    assertEquals(SmsOutcome.FAILED, CallRules.smsOutcome(3, 1, 2, 4, 1))   // un morceau est parti : recommencer ferait un doublon
    assertEquals(SmsOutcome.FAILED, CallRules.smsOutcome(1, 0, 1, 1, 1))   // refus de l'opérateur
    assertEquals(SmsOutcome.FAILED, CallRules.smsOutcome(1, 0, 1, 4, 5))   // cinq essais : on arrête et on le dit
    assertEquals(listOf(1L, 2L, 5L, 15L, 30L), (1..5).map { CallRules.retryDelay(it) / 60_000 })
  }
}
