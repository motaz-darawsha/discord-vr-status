/**
 * discord.js bot example: the silent companion session adds client_status.vr
 * to the bot account.
 *
 *   DISCORD_BOT_TOKEN=... npm start
 *
 * The companion is experimental: Discord can change the undocumented behavior.
 */
import { Client, Events, GatewayIntentBits } from 'discord.js';
import { attachVrBot, withVrBotIdentity } from 'discord-vr-status/bot';

const token = process.env.DISCORD_BOT_TOKEN;
if (!token) {
  console.error('Set DISCORD_BOT_TOKEN first.');
  process.exit(1);
}

const client = new Client(
  withVrBotIdentity({ intents: [GatewayIntentBits.Guilds] }),
);

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`Logged in as ${readyClient.user.tag}.`);

  try {
    const vr = await attachVrBot(readyClient); // one extra silent session
    console.log('Companion connected; the VR badge is live on the bot account.');

    let stopping = false;
    const shutdown = async () => {
      if (stopping) return;
      stopping = true;
      await vr.stop();
      client.destroy();
      process.exit(0);
    };
    process.once('SIGINT', () => void shutdown());
    process.once('SIGTERM', () => void shutdown());
  } catch (error) {
    // Without this catch a bad token is an unhandled rejection and Node exits.
    console.error(`Companion failed: ${error.message}`);
  }
});

client.login(token).catch((error) => {
  console.error(`Login failed: ${error.message}`);
  process.exit(1);
});
