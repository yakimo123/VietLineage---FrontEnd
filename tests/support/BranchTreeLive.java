import com.company.project.VietLineageApplication;
import com.company.project.module.user.entity.User;
import com.company.project.module.user.enums.UserStatus;
import com.company.project.module.user.repository.UserRepository;
import com.company.project.module.clan.entity.*;
import com.company.project.module.clan.enums.MembershipStatus;
import com.company.project.module.clan.repository.*;
import com.company.project.module.familytree.entity.*;
import com.company.project.module.familytree.repository.*;
import com.company.project.module.subscription.entity.SubscriptionSettings;
import com.company.project.module.subscription.repository.SubscriptionSettingsRepository;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.web.servlet.context.ServletWebServerApplicationContext;
import org.springframework.security.crypto.password.PasswordEncoder;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
public class BranchTreeLive {
 public static void main(String[] args) throws Exception {
  try(var ctx = SpringApplication.run(VietLineageApplication.class,
   "--server.port=0", "--server.address=127.0.0.1", "--spring.datasource.url=jdbc:h2:mem:branch_ui_live;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
   "--spring.jpa.hibernate.ddl-auto=create-drop", "--spring.flyway.enabled=false", "--spring.h2.console.enabled=false",
   "--app.event-reminders.enabled=false", "--logging.level.root=WARN")) {
   var users=ctx.getBean(UserRepository.class); var passwords=ctx.getBean(PasswordEncoder.class);
   String password="Branch-"+UUID.randomUUID()+"!7";
   var owner=users.saveAndFlush(User.builder().email("branch-owner-"+UUID.randomUUID()+"@example.test").fullName("Chu ho thu nghiem").passwordHash(passwords.encode(password)).emailVerified(true).status(UserStatus.ACTIVE).build());
   var head=users.saveAndFlush(User.builder().email("branch-head-"+UUID.randomUUID()+"@example.test").fullName("Truong chi thu nghiem").passwordHash(passwords.encode(password)).emailVerified(true).status(UserStatus.ACTIVE).build());
   var clan=ctx.getBean(ClanRepository.class).saveAndFlush(Clan.builder().code("TEST-"+UUID.randomUUID()).name("Dong ho kiem thu chi").owner(owner).build());
   for(var user:List.of(owner,head)) ctx.getBean(ClanMembershipRepository.class).saveAndFlush(ClanMembership.builder().user(user).clan(clan).status(MembershipStatus.ACTIVE).build());
   var tree=ctx.getBean(FamilyTreeRepository.class).saveAndFlush(FamilyTree.builder().name("Cay thu nghiem").clan(clan).build());
   var root=ctx.getBean(FamilyMemberRepository.class).saveAndFlush(FamilyMember.builder().fullName("Goc chi thu nghiem").familyTree(tree).build());
   var branch=new FamilyBranch();branch.setTree(tree);branch.setRootMember(root);branch.setName("Chi thu nghiem");branch.setHeadUser(head);branch.setManagementEnabled(true);ctx.getBean(FamilyBranchRepository.class).saveAndFlush(branch);
   var settings=new SubscriptionSettings(); settings.setId(1L);settings.setFreeMaxTrees(100);settings.setFreeMaxMembers(10000);settings.setNewOrdersEnabled(true);settings.setRenewalsEnabled(true);settings.setCheckoutTtlMinutes(15);ctx.getBean(SubscriptionSettingsRepository.class).saveAndFlush(settings);
   var fe=Path.of(args[0]); var out=Path.of("target/branch-tree-live").toAbsolutePath();
   var input=Map.of("owner",owner.getEmail(),"head",head.getEmail(),"password",password,"branchId",branch.getId(),"treeId",tree.getId(),"rootId",root.getId(),"backend","http://127.0.0.1:"+((ServletWebServerApplicationContext)ctx).getWebServer().getPort(),"artifacts",out.toString());
   var proc=new ProcessBuilder("node",fe.resolve("tests/support/branch-tree-live.mjs").toString()).directory(fe.toFile()).redirectErrorStream(true).redirectOutput(out.resolve("browser.log").toFile()).start();
   try {proc.getOutputStream().write(ctx.getBean(ObjectMapper.class).writeValueAsBytes(input));proc.getOutputStream().close();if(!proc.waitFor(180,TimeUnit.SECONDS)||proc.exitValue()!=0)throw new IllegalStateException("Live browser failed; inspect browser.log");} finally {if(proc.isAlive()){proc.descendants().forEach(ProcessHandle::destroyForcibly);proc.destroyForcibly();}}
   System.out.println("BRANCH_UI_LIVE_PASS");
  }
 }
}
