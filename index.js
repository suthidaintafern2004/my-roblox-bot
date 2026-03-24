const {
  Client,
  GatewayIntentBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  InteractionType,
  ChannelType,
} = require("discord.js");
const express = require("express"); // เพิ่มเพื่อทำ Keep Alive

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
  ],
});

// --- ระบบ Keep Alive สำหรับ Koyeb ---
const app = express();
app.get("/", (req, res) => res.send("Bot is Online!"));
app.listen(8080); // Koyeb มักจะเช็ก Port 8080

// --- ดึงข้อมูลจาก Environment Variables ---
const TOKEN = process.env.TOKEN; // เปลี่ยนเป็นแบบนี้แทนการใส่ Token ตรงๆ
const ADMIN_LOG_CHANNEL_ID = "1482958540409933905";
const VERIFIED_ROLE_ID = "1481220897544208404";

const userStates = new Map();

client.once("ready", () => {
  console.log(`✅ บอทระบบ Ticket ออนไลน์แล้ว: ${client.user.tag}`);
});

// 1. คำสั่งสร้างปุ่มเริ่มต้น
client.on("messageCreate", async (msg) => {
  if (msg.author.bot) return;
  if (msg.content === "!setup" && msg.member.permissions.has("Administrator")) {
    const embed = new EmbedBuilder()
      .setTitle("🛡️ ระบบยืนยันตัวตน (Private Verification)")
      .setDescription(
        "กดปุ่มด้านล่างเพื่อสร้างห้องยืนยันตัวตนส่วนตัว\n*(ข้อมูลของคุณจะเห็นเฉพาะทีมงานเท่านั้น)*",
      )
      .setColor("#2b2d31");
    const btn = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("create_ticket")
        .setLabel("📩 เริ่มยืนยันตัวตน")
        .setStyle(ButtonStyle.Primary),
    );
    msg.channel.send({ embeds: [embed], components: [btn] });
  }
});

client.on("interactionCreate", async (interaction) => {
  // 2. เมื่อกดปุ่มเริ่ม -> สร้างห้องลับ (Private Thread)
  if (interaction.isButton() && interaction.customId === "create_ticket") {
    try {
      const thread = await interaction.channel.threads.create({
        name: `verify-${interaction.user.username}`,
        autoArchiveDuration: 60,
        type: ChannelType.PrivateThread,
        reason: "Verification Ticket",
      });

      await thread.members.add(interaction.user.id);

      const welcomeEmbed = new EmbedBuilder()
        .setTitle("🔒 ห้องยืนยันตัวตนส่วนตัว")
        .setDescription(
          'กรุณากดปุ่ม **"กรอกข้อมูล"** ด้านล่าง และส่งรูปหลักฐานในห้องนี้ครับ',
        )
        .setColor("Green");

      const actionBtn = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("open_modal")
          .setLabel("📝 กรอกข้อมูล")
          .setStyle(ButtonStyle.Success),
      );

      await thread.send({
        content: `<@${interaction.user.id}>`,
        embeds: [welcomeEmbed],
        components: [actionBtn],
      });
      await interaction.reply({
        content: `✅ สร้างห้องลับให้คุณแล้ว: <#${thread.id}>`,
        ephemeral: true,
      });
    } catch (err) {
      console.error(err);
      await interaction.reply({
        content: "❌ ไม่สามารถสร้างห้องได้ โปรดเช็กสิทธิ์บอท",
        ephemeral: true,
      });
    }
  }

  // 3. เปิด Modal
  if (interaction.isButton() && interaction.customId === "open_modal") {
    const modal = new ModalBuilder()
      .setCustomId("v_modal")
      .setTitle("ข้อมูลผู้สมัคร");
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("n")
          .setLabel("ชื่อในเกม")
          .setStyle(TextInputStyle.Short),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("a")
          .setLabel("อายุ")
          .setStyle(TextInputStyle.Short),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("id")
          .setLabel("Roblox ID")
          .setStyle(TextInputStyle.Short),
      ),
    );
    await interaction.showModal(modal);
  }

  // 4. บันทึกข้อมูล Modal
  if (
    interaction.type === InteractionType.ModalSubmit &&
    interaction.customId === "v_modal"
  ) {
    userStates.set(interaction.user.id, {
      name: interaction.fields.getTextInputValue("n"),
      age: interaction.fields.getTextInputValue("a"),
      rid: interaction.fields.getTextInputValue("id"),
      threadId: interaction.channel.id,
    });
    await interaction.reply({
      content:
        "✅ ข้อมูลส่วนที่ 1 บันทึกแล้ว! **กรุณาส่งรูปหลักฐาน (Screenshot) ลงในห้องนี้ได้เลยครับ**",
    });
  }

  // 5. เมื่อแอดมินกดอนุมัติ
  if (interaction.isButton() && interaction.customId.startsWith("app_")) {
    const [, uid, tid] = interaction.customId.split("_");
    try {
      const guild = interaction.guild;
      const member = await guild.members.fetch(uid);
      await member.roles.add(VERIFIED_ROLE_ID);

      const thread = await guild.channels.fetch(tid);
      if (thread) await thread.delete();

      await interaction.update({
        content: `🟢 อนุมัติสำเร็จและลบห้องลับแล้วโดย ${interaction.user.username}`,
        components: [],
        embeds: interaction.message.embeds,
      });
      member
        .send("🎉 ยินดีด้วย! คุณได้รับการอนุมัติยศในเซิร์ฟเวอร์เรียบร้อยแล้ว")
        .catch(() => null);
    } catch (e) {
      console.error(e);
      await interaction.reply({
        content:
          "❌ เกิดข้อผิดพลาดในการให้ยศหรือลบห้อง (แอดมินอาจทำไปแล้วหรือยศบอทต่ำกว่ายศที่ต้องให้)",
        ephemeral: true,
      });
    }
  }
});

// 6. ดักจับรูปภาพในห้อง Thread
client.on("messageCreate", async (m) => {
  if (m.author.bot) return;
  if (userStates.has(m.author.id) && m.attachments.size > 0) {
    const data = userStates.get(m.author.id);
    if (m.channel.id !== data.threadId) return;

    const adminLog = client.channels.cache.get(ADMIN_LOG_CHANNEL_ID);
    if (!adminLog) return console.log("หาช่อง Admin Log ไม่เจอ");

    const embed = new EmbedBuilder()
      .setTitle("📥 คำขอใหม่จากห้อง Ticket")
      .addFields(
        { name: "ผู้ส่ง", value: `<@${m.author.id}>`, inline: true },
        {
          name: "ชื่อ/อายุ",
          value: `${data.name} (${data.age})`,
          inline: true,
        },
        {
          name: "โปรไฟล์",
          value: `[Roblox Profile](https://www.roblox.com/users/${data.rid}/profile)`,
        },
      )
      .setImage(m.attachments.first().url)
      .setColor("Blue");

    const btns = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`app_${m.author.id}_${m.channel.id}`)
        .setLabel("อนุมัติและลบห้อง")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`deny_${m.author.id}`)
        .setLabel("ปฏิเสธ")
        .setStyle(ButtonStyle.Danger),
    );

    await adminLog.send({ embeds: [embed], components: [btns] });
    userStates.delete(m.author.id);
    await m.reply(
      "📤 ส่งข้อมูลให้ทีมงานแล้ว ห้องนี้จะถูกปิดเมื่อการตรวจสอบเสร็จสิ้นครับ",
    );
  }
});

// ดักจับ Error ป้องกันบอทดับ
process.on("unhandledRejection", (error) =>
  console.error("Unhandled promise rejection:", error),
);

client.login(TOKEN);
