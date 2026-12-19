// Trimmed from rive-runtime d729d2a3 include/rive/component.hpp.
namespace rive
{
class Component : public ComponentBase, public ComponentContainer
{
public:
  StatusCode import(ImportStack& importStack) override;
  bool claimsArtboardSlot(ImportStack& importStack) const override
  {
    return true;
  }
};
} // namespace rive
