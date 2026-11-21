#import <React/RCTBridgeModule.h>
#import <UIKit/UIKit.h>

#if DEBUG
@interface BKBInspector : NSObject <RCTBridgeModule>
@end

@implementation BKBInspector
RCT_EXPORT_MODULE()

+ (BOOL)requiresMainQueueSetup
{
  return YES;
}

- (dispatch_queue_t)methodQueue
{
  return dispatch_get_main_queue();
}

RCT_EXPORT_METHOD(getOrientation:(RCTResponseSenderBlock)receive)
{
  UIApplication *application = UIApplication.sharedApplication;
  UIInterfaceOrientation orientation = UIInterfaceOrientationUnknown;
  if (application.applicationState == UIApplicationStateActive) {
    NSMutableSet<NSNumber *> *orientations = [NSMutableSet new];
    if (@available(iOS 13.0, *)) {
      for (UIScene *scene in application.connectedScenes) {
        if (![scene isKindOfClass:UIWindowScene.class] ||
            scene.activationState != UISceneActivationStateForegroundActive) continue;
        [orientations addObject:@(((UIWindowScene *)scene).interfaceOrientation)];
      }
    }
    if (orientations.count == 1) orientation = orientations.anyObject.integerValue;
    else if (orientations.count == 0) {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
      orientation = application.statusBarOrientation;
#pragma clang diagnostic pop
    }
  }
  NSString *name;
  switch (orientation) {
    case UIInterfaceOrientationPortrait: name = @"portrait"; break;
    case UIInterfaceOrientationPortraitUpsideDown: name = @"portrait-upside-down"; break;
    case UIInterfaceOrientationLandscapeLeft: name = @"landscape-left"; break;
    case UIInterfaceOrientationLandscapeRight: name = @"landscape-right"; break;
    default: name = @"unavailable";
  }
  receive(@[name]);
}
@end
#endif
