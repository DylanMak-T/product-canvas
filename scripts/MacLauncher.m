#import <Cocoa/Cocoa.h>
#import <signal.h>

@interface Launcher : NSObject <NSApplicationDelegate>
@property(strong) NSTask *service;
@property BOOL stopping;
@end

@implementation Launcher
- (void)failed {
    if (self.stopping) return;
    NSAlert *alert=[NSAlert new];
    alert.messageText=@"商品图工作台未能启动";
    alert.informativeText=@"请确认应用完整，当前用户有可用的磁盘空间，然后重新打开。";
    [alert runModal];
    [NSApp terminate:nil];
}

- (void)applicationDidFinishLaunching:(NSNotification *)note {
    NSMenu *bar = [NSMenu new];
    NSMenuItem *item = [NSMenuItem new];
    [bar addItem:item];
    NSMenu *menu = [NSMenu new];
    NSMenuItem *reopen=[menu addItemWithTitle:@"打开工作台" action:@selector(openStudio:) keyEquivalent:@"o"];
    reopen.target=self;
    [menu addItemWithTitle:@"退出Product Canvas" action:@selector(terminate:) keyEquivalent:@"q"];
    item.submenu=menu;
    NSApp.mainMenu=bar;
    NSURL *root=NSBundle.mainBundle.resourceURL;
    NSURL *support=[NSFileManager.defaultManager URLForDirectory:NSApplicationSupportDirectory inDomain:NSUserDomainMask appropriateForURL:nil create:YES error:nil];
    if (!support) { [self failed]; return; }
    NSTask *child=[NSTask new];
    child.executableURL=[root URLByAppendingPathComponent:@"runtime/bin/python3.12"];
    child.arguments=@[@"-I",@"-B",[root URLByAppendingPathComponent:@"scripts/launch.py"].path];
    child.environment=@{@"CANVAS_HOME":[support URLByAppendingPathComponent:@"Product Canvas"].path,
                        @"CANVAS_PORT":@"0",@"PATH":@"/usr/bin:/bin:/usr/sbin:/sbin",@"HOME":NSHomeDirectory(),@"LANG":@"en_US.UTF-8"};
    child.terminationHandler=^(NSTask *task) {
        dispatch_async(dispatch_get_main_queue(), ^{[self failed];});
    };
    self.service=child;
    NSError *err=nil;
    if (![child launchAndReturnError:&err]) [self failed];
}

- (void)openStudio:(id)sender {
    if (self.service.running) kill(self.service.processIdentifier,SIGWINCH);
}

- (BOOL)applicationShouldHandleReopen:(NSApplication *)app hasVisibleWindows:(BOOL)flag {
    [self openStudio:nil];
    return YES;
}

- (void)applicationWillTerminate:(NSNotification *)note {
    self.stopping=YES;
    if (self.service.running) {
        [self.service terminate];
        [self.service waitUntilExit];
    }
}
@end

int main(int argc,const char *argv[]) {
    @autoreleasepool {
        NSApplication *app=NSApplication.sharedApplication;
        Launcher *delegate=[Launcher new];
        app.delegate=delegate;
        [app run];
        (void)delegate;
    }
    return 0;
}
